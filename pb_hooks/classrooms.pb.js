routerAdd("GET", "/api/capr/dashboard", (e) => {
    const capr = require(`${__hooks}/capr.js`);
    const role = capr.schoolUser(e);
    const now = Date.now();
    if (role === "student") {
        return e.json(200, { role, active: capr.classroomView(e.app, e.auth, now) });
    }

    const engineer = role === "engineer";
    const teacher = e.auth.id;
    const classes = capr.find(e.app, "classes", engineer ? "" : "teacher = {:teacher}",
        "name", { teacher });
    const slots = capr.find(e.app, "class_slots", engineer ? "" : "course.teacher = {:teacher}",
        "weekday,slot", { teacher });
    const roomIds = new Set(slots.map((slot) => slot.getString("classroom")));
    roomIds.add(e.auth.getString("room"));
    const rooms = capr.find(e.app, "classrooms", "", "name")
        .filter((room) => engineer || roomIds.has(room.id));
    const enrollments = capr.find(e.app, "enrollments", engineer ? "" : "course.teacher = {:teacher}",
        "", { teacher });

    return e.json(200, {
        role,
        name: e.auth.getString("name"),
        rooms: rooms.map((room) => ({ id: room.id, name: room.getString("name"), guid: room.getString("guid") })),
        devices: engineer ? capr.find(e.app, "devices", "", "name").map((device) => ({
            id: device.id, name: device.getString("name"), guid: device.getString("guid"),
            room: device.getString("classroom"),
        })) : [],
        classes: classes.map((course) => ({ id: course.id, name: course.getString("name"), teacher: course.getString("teacher") })),
        slots: slots.map((slot) => ({
            id: slot.id, course: slot.getString("course"), room: slot.getString("classroom"),
            weekday: slot.getInt("weekday"), slot: slot.getInt("slot"),
        })),
        enrollments: enrollments.map((row) => ({
            id: row.id, course: row.getString("course"),
            ...accountSummary(e.app.findRecordById("users", row.getString("student"))),
        })),
        teachers: engineer ? capr.find(e.app, "users", "role = 'teacher'", "name")
            .map((user) => ({ id: user.id, ...accountSummary(user) })) : [],
        students: engineer ? capr.find(e.app, "users", "role = 'student'", "name")
            .map((user) => ({ id: user.id, name: user.getString("name"), email: user.email() })) : [],
        smsRecipients: engineer ? capr.find(e.app, "users", "role = 'teacher' || role = 'engineer'", "name")
            .map((user) => ({ id: user.id, name: user.getString("name"), gateway: user.getString("sms_gateway"),
                number: user.getString("sms_number") })) : [],
        smsGateways: engineer ? capr.find(e.app, "sms_devices", "", "email")
            .map((gateway) => ({ id: gateway.id, name: gateway.email() })) : [],
        alarms: capr.find(e.app, "alarms", "owner = {:owner} && disabled = false", "-created", { owner: e.auth.id })
            .map((alarm) => ({
                id: alarm.id, room: alarm.getString("classroom"), metric: alarm.getString("metric"),
                threshold: alarm.getFloat("threshold"), channel: alarm.getString("channel"),
            })),
        smsReady: Boolean(e.auth.getString("sms_gateway") && e.auth.getString("sms_number")),
    });

    function accountSummary(user) {
        return { user: user.id, name: user.getString("name"), pending: Boolean(user.getString("setup_token_hash")) };
    }
}, $apis.requireAuth("users"));

routerAdd("GET", "/api/capr/classrooms/{id}/readings", (e) => {
    const capr = require(`${__hooks}/capr.js`);
    if (capr.schoolUser(e) === "student") throw new ForbiddenError();
    const room = e.request.pathValue("id");
    capr.ownedRoom(e.app, e.auth, room);
    const now = Date.now();
    const latest = e.app.findRecordsByFilter("readings", "classroom = {:room} && observed_at <= {:now}",
        "-observed_at", 1, 0, { room, now: capr.timestamp(now) })[0];
    return e.json(200, {
        reading: latest ? { at: latest.getString("observed_at"), values: latest.get("payload") } : null,
        average: capr.readingSummary(e.app, room, now - 600000, now),
    });
}, $apis.requireAuth("users"));

routerAdd("POST", "/api/capr/manage/{action}", (e) => {
    const capr = require(`${__hooks}/capr.js`);
    const role = capr.schoolUser(e);
    if (role === "student") throw new ForbiddenError();
    const action = e.request.pathValue("action");
    const body = e.requestInfo().body;
    if (role !== "engineer" && !["student", "enroll", "unenroll", "reissue-setup", "alarm", "remove-alarm"].includes(action)) {
        throw new ForbiddenError();
    }

    let id;
    let invite;
    let added;
    e.app.runInTransaction((app) => {
        switch (action) {
        case "classroom":
            id = capr.put(app, "classrooms", { guid: capr.guid(body.guid), name: capr.text(body.name, 100),
                faculty: capr.text(body.faculty, 100) }).id;
            return;
        case "device": {
            app.findRecordById("classrooms", body.room);
            const guid = capr.guid(body.guid);
            const existing = capr.find(app, "devices", "guid = {:guid}", "", { guid })[0];
            if (existing) {
                existing.set("classroom", body.room);
                if (body.name) existing.set("name", capr.text(body.name, 100));
                app.save(existing);
                id = existing.id;
            } else {
                id = capr.put(app, "devices", { guid, classroom: body.room,
                    name: body.name ? capr.text(body.name, 100) : "" }).id;
            }
            return;
        }
        case "teacher":
        case "student": {
            const values = {
                name: capr.text(body.name, 100), email: capr.text(body.email, 254).toLowerCase(),
                password: $security.randomString(48), role: action,
            };
            if (action === "teacher" && body.room) {
                app.findRecordById("classrooms", body.room);
                values.room = body.room;
            }
            const courses = action === "student" ? capr.chosenClasses(app, e.auth, body) : [];
            if (capr.find(app, "users", "email = {:email}", "", { email: values.email }).length) {
                throw new BadRequestError(action === "student" ? "This email already has an account. Use Enroll an existing student."
                    : "This email already has an account.");
            }
            const user = capr.put(app, "users", values);
            for (const course of courses) capr.put(app, "enrollments", { course: course.id, student: user.id });
            invite = require(`${__hooks}/account-setup.js`).issue(app, user);
            id = user.id;
            return;
        }
        case "reissue-setup": {
            const user = app.findRecordById("users", body.user);
            const targetRole = user.getString("role");
            if (!["student", "teacher"].includes(targetRole) || (role === "teacher" &&
                (targetRole !== "student" || !capr.find(app, "enrollments", "student = {:student} && course.teacher = {:teacher}",
                    "", { student: user.id, teacher: e.auth.id }).length))) {
                throw new ForbiddenError();
            }
            if (!user.getString("setup_token_hash")) throw new BadRequestError("This account has already set a password.");
            invite = require(`${__hooks}/account-setup.js`).issue(app, user);
            return;
        }
        case "class": {
            const teacher = app.findRecordById("users", body.teacher);
            if (teacher.getString("role") !== "teacher") throw new BadRequestError("Select a teacher.");
            id = capr.put(app, "classes", { name: capr.text(body.name, 100), teacher: teacher.id }).id;
            return;
        }
        case "slot":
            added = capr.addSlots(app, [{ course: body.course, room: body.room,
                days: [body.weekday], start: body.slot, end: body.slot + 1 }]);
            return;
        case "schedule":
            added = capr.addSlots(app, body.entries);
            return;
        case "remove-slot": {
            const slot = app.findRecordById("class_slots", body.id);
            app.delete(slot);
            return;
        }
        case "enroll": {
            const courses = capr.chosenClasses(app, e.auth, body);
            if (body.student && role !== "engineer") throw new ForbiddenError();
            const student = body.student
                ? app.findRecordById("users", body.student)
                : app.findAuthRecordByEmail("users", capr.text(body.email, 254).toLowerCase());
            if (student.getString("role") !== "student") throw new BadRequestError("Select a student.");
            added = 0;
            for (const course of courses) {
                if (capr.find(app, "enrollments", "student = {:student} && course = {:course}", "",
                    { student: student.id, course: course.id }).length) continue;
                capr.put(app, "enrollments", { course: course.id, student: student.id });
                added++;
            }
            return;
        }
        case "sms-gateway": {
            const user = app.findRecordById("users", body.user);
            if (!["teacher", "engineer"].includes(user.getString("role"))) throw new BadRequestError("Select a teacher or engineer.");
            const gateway = body.gateway || "";
            const number = typeof body.number === "string" ? body.number.trim() : "";
            if (gateway && !/^\+[1-9][0-9]{1,14}$/.test(number)) {
                throw new BadRequestError("Enter the recipient's phone number in international format, such as +905001234567.");
            }
            if (!gateway &&
                capr.find(app, "alarms", "owner = {:owner} && disabled = false && channel != 'email'",
                    "", { owner: user.id }).length) {
                throw new BadRequestError("Remove this account's active SMS alarms before removing SMS delivery.");
            }
            if (gateway) app.findRecordById("sms_devices", gateway);
            user.set("sms_gateway", gateway);
            user.set("sms_number", gateway ? number : "");
            app.save(user);
            return;
        }
        case "unenroll": {
            const enrollment = app.findRecordById("enrollments", body.id);
            capr.ownedClass(app, e.auth, enrollment.getString("course"));
            app.delete(enrollment);
            return;
        }
        case "alarm":
            app.findRecordById("classrooms", body.room);
            capr.ownedRoom(app, e.auth, body.room);
            if (!["T", "CO2"].includes(body.metric) || !Number.isFinite(body.threshold) ||
                !["email", "sms", "both"].includes(body.channel)) {
                throw new BadRequestError("Select a metric, threshold, and channel.");
            }
            if (body.channel !== "email" && !(e.auth.getString("sms_gateway") && e.auth.getString("sms_number"))) {
                throw new BadRequestError("Set an SMS gateway and phone number for this account first.");
            }
            id = capr.put(app, "alarms", { classroom: body.room, owner: e.auth.id, metric: body.metric,
                threshold: body.threshold, channel: body.channel }).id;
            return;
        case "remove-alarm": {
            const alarm = app.findRecordById("alarms", body.id);
            if (alarm.getString("owner") !== e.auth.id) throw new ForbiddenError();
            alarm.set("disabled", true);
            app.save(alarm);
            return;
        }
        default:
            throw new NotFoundError();
        }
    });
    if (invite) e.response.header().set("Cache-Control", "no-store");
    return e.json(200, { id: id || null, invite: invite || null, added });
}, $apis.bodyLimit(8192), $apis.requireAuth("users"));
