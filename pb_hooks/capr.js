const startMinute = 8 * 60 + 30;
const slotMinutes = 20;

function schoolUser(e) {
    const role = e.auth.getString("role");
    if (!["engineer", "teacher", "student"].includes(role)) {
        throw new ForbiddenError("This account has no CAPR role.");
    }
    return role;
}

function find(app, name, filter = "", sort = "", params = {}) {
    return app.findRecordsByFilter(name, filter, sort, 0, 0, params);
}

function put(app, collection, values) {
    const record = new Record(app.findCollectionByNameOrId(collection), values);
    app.save(record);
    return record;
}

function text(value, max) {
    if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
        throw new BadRequestError("A required text field is missing or too long.");
    }
    return value.trim();
}

function guid(value) {
    if (value == null || value === "") {
        const hex = "0123456789abcdef";
        const random = (length, alphabet = hex) => $security.randomStringWithAlphabet(length, alphabet);
        return `${random(8)}-${random(4)}-4${random(3)}-${random(1, "89ab")}${random(3)}-${random(12)}`;
    }
    if (typeof value !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
        throw new BadRequestError("A CAPR ID must be a GUID.");
    }
    return value.toLowerCase();
}

function ownedRoom(app, user, room) {
    if (user.getString("role") === "engineer" || user.getString("room") === room) {
        return;
    }
    const assigned = find(app, "class_slots", "classroom = {:room} && course.teacher = {:teacher}",
        "", { room, teacher: user.id });
    if (!assigned.length) {
        throw new ForbiddenError("This classroom is not assigned to you.");
    }
}

function ownedClass(app, user, courseId) {
    const course = app.findRecordById("classes", courseId);
    if (user.getString("role") !== "engineer" && course.getString("teacher") !== user.id) {
        throw new ForbiddenError("This class is not assigned to you.");
    }
    return course;
}

function chosenClasses(app, user, body) {
    const ids = Array.isArray(body.courses) ? [...new Set(body.courses)] : [body.course];
    if (!ids.length || ids.length > 50 || ids.some((id) => typeof id !== "string" || !id)) {
        throw new BadRequestError("Select at least one class.");
    }
    return ids.map((id) => ownedClass(app, user, id));
}

function addSlots(app, entries) {
    if (!Array.isArray(entries) || !entries.length || entries.length > 10 ||
        entries.some((entry) => !entry || typeof entry !== "object")) {
        throw new BadRequestError("Add between one and ten class blocks.");
    }
    const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    let added = 0;
    for (const { course: courseId, room, days, start, end } of entries) {
        if (!Array.isArray(days) || !days.length || days.some((day) => !Number.isInteger(day) || day < 0 || day > 6) ||
            !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 26 || end <= start) {
            throw new BadRequestError("Choose at least one day and an end time after the start.");
        }
        const course = app.findRecordById("classes", courseId);
        const classroom = app.findRecordById("classrooms", room);
        const teacher = course.getString("teacher");
        const bookings = find(app, "class_slots",
            "slot >= {:start} && slot < {:end} && (classroom = {:room} || course.teacher = {:teacher})",
            "", { start, end, room, teacher });
        for (const day of new Set(days)) {
            for (let slot = start; slot < end; slot++) {
                const occupied = bookings.filter((entry) => entry.getInt("weekday") === day && entry.getInt("slot") === slot);
                if (occupied.some((entry) => entry.getString("course") === course.id && entry.getString("classroom") === room)) continue;
                if (occupied.length) {
                    const minute = startMinute + slot * slotMinutes;
                    const time = `${Math.floor(minute / 60)}:${String(minute % 60).padStart(2, "0")}`;
                    throw new BadRequestError(`${course.getString("name")}: ${weekdays[day]} at ${time} conflicts with another booking for the teacher or ${classroom.getString("name")}. No time slots were saved.`);
                }
                put(app, "class_slots", { course: course.id, classroom: room, weekday: day, slot });
                added++;
            }
        }
    }
    return added;
}

function readingSummary(app, room, since, now) {
    const metrics = ["T", "H", "CO2", "PM1", "PM2_5", "PM4", "PM10", "VOC", "NOx"];
    const columns = metrics.map((metric) =>
        `'${metric}', AVG(CASE WHEN json_type(payload, '$.${metric}') IN ('integer','real')
             THEN json_extract(payload, '$.${metric}') END)`).join(", ");
    const row = new DynamicModel({ averages: "" });
    app.db().newQuery(`SELECT json_object(${columns}) AS averages FROM readings
        WHERE classroom = {:room} AND observed_at >= {:since} AND observed_at <= {:now}`)
        .bind({ room, since: timestamp(since), now: timestamp(now) }).one(row);
    return JSON.parse(row.averages);
}

function timestamp(milliseconds) {
    return new Date(milliseconds).toISOString().replace("T", " ");
}

function classroomView(app, user, now) {
    // PocketBase runs with TZ=Europe/Istanbul.
    const local = new Date(now);
    const weekday = local.getDay();
    const elapsed = local.getHours() * 60 + local.getMinutes() - startMinute;
    const slot = Math.floor(elapsed / slotMinutes);
    if (slot < 0 || slot >= 26) {
        return null;
    }

    const enrollments = find(app, "enrollments", "student = {:student}", "", { student: user.id });
    const courses = new Set(enrollments.map((row) => row.getString("course")));
    const schedule = find(app, "class_slots", "weekday = {:weekday}", "slot", { weekday })
        .filter((row) => courses.has(row.getString("course")));
    const active = schedule.filter((row) => row.getInt("slot") === slot);
    if (active.length !== 1) {
        return null;
    }

    const room = active[0].getString("classroom");
    const course = active[0].getString("course");
    const consecutive = new Set(schedule
        .filter((row) => row.getString("course") === course && row.getString("classroom") === room)
        .map((row) => row.getInt("slot")));
    let first = slot;
    let last = slot;
    while (consecutive.has(first - 1)) first--;
    while (consecutive.has(last + 1)) last++;
    const date = [local.getFullYear(), local.getMonth(), local.getDate()];
    const startsAt = new Date(...date, 0, startMinute + first * slotMinutes).getTime();
    const endsAt = new Date(...date, 0, startMinute + (last + 1) * slotMinutes).getTime();
    return {
        classroom: app.findRecordById("classrooms", room).getString("name"),
        course: app.findRecordById("classes", course).getString("name"),
        expiresAt: new Date(endsAt).toISOString(),
        average: readingSummary(app, room, Math.max(startsAt, now - 600000), now),
    };
}

module.exports = { schoolUser, find, put, text, guid, ownedRoom, ownedClass, chosenClasses, addSlots,
    readingSummary, timestamp, classroomView };
