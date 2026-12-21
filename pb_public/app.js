"use strict";

const login = document.querySelector("#login");
const dashboard = document.querySelector("#dashboard");
const notice = document.querySelector("#notice");
const logout = document.querySelector("#logout");
const accountSetup = document.querySelector("#account-setup");
const inviteDialog = document.querySelector("#setup-link");
const inviteContent = document.querySelector("#setup-link-content");
const labels = { T: "Temperature (°C)", H: "Humidity (%)", CO2: "CO₂ (ppm)", PM1: "PM1",
    PM2_5: "PM2.5", PM4: "PM4", PM10: "PM10", VOC: "VOC", NOx: "NOx" };
const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
let token = sessionStorage.getItem("capr-token") || "";
let refreshTimer;
let expiryTimer;
let currentPage = "Overview";
let selectedRoom = "";
let scheduleDay = "";
let expandedDevice = "";
let setupPageName = "Rooms and devices";
let deviceRoom = "";
let studentPanel = "";
let selectedStudent = "";

async function api(path, body) {
    const response = await fetch(path, {
        method: body === undefined ? "GET" : "POST",
        headers: {
            ...(body === undefined ? {} : { "Content-Type": "application/json" }),
            ...(token ? { Authorization: token } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        cache: "no-store",
    });
    const result = await response.json();
    if (!response.ok) {
        const details = Object.values(result.data || {}).map((field) => field.message).filter(Boolean);
        if (response.status === 401 && token) signOut();
        throw new Error(details.join(" ") || result.message || `Request failed (${response.status}).`);
    }
    return result;
}

function element(tag, text) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
}

function section(parent, title) {
    const panel = element("section");
    panel.className = "card";
    panel.append(element("h2", title));
    parent.append(panel);
    return panel;
}

function metricList(values) {
    const list = element("ul");
    list.className = "metrics";
    for (const [key, label] of Object.entries(labels)) {
        if (typeof values?.[key] !== "number") continue;
        const tile = element("li");
        tile.append(element("span", label), element("strong", values[key].toFixed(1)));
        list.append(tile);
    }
    return list.children.length ? list : empty("No readings yet.");
}

function empty(text) {
    const placeholder = element("p", text);
    placeholder.className = "empty";
    return placeholder;
}

function optionList(records) {
    return records.map(({ id, name }) => [id, name]);
}

function field(name, label, typeOrOptions, optional = false) {
    const wrapper = element("label", label);
    const input = element(Array.isArray(typeOrOptions) ? "select" : "input");
    input.name = name;
    input.required = !optional;
    if (Array.isArray(typeOrOptions)) {
        if (!optional) {
            const placeholder = element("option", `Select ${label.toLowerCase()}…`);
            placeholder.value = "";
            placeholder.disabled = true;
            placeholder.selected = true;
            input.append(placeholder);
        }
        for (const [value, text] of typeOrOptions) {
            const option = element("option", text);
            option.value = value;
            input.append(option);
        }
    } else {
        input.type = typeOrOptions;
        if (input.type === "number") input.step = "any";
        if (input.type === "password") input.autocomplete = "new-password";
    }
    wrapper.append(input);
    return wrapper;
}

function existingGuid(label) {
    const details = element("details");
    details.append(element("summary", "Use an existing ID"),
        element("p", "Leave blank to let CAPR generate a new ID."), field("guid", label, "text", true));
    return details;
}

function form(parent, action, title, fields, label = title) {
    const node = element("form");
    node.setAttribute("aria-label", label);
    const button = element("button", title);
    node.append(...fields, button);
    node.addEventListener("submit", async (event) => {
        event.preventDefault();
        const submitted = new FormData(node);
        const data = Object.fromEntries(submitted);
        if (node.querySelector("[name=courses]")) data.courses = submitted.getAll("courses");
        for (const name of ["threshold", "weekday", "slot"]) {
            if (name in data) data[name] = Number(data[name]);
        }
        if (data.courses?.length === 0) {
            notice.textContent = "Select at least one class.";
            node.querySelector("[name=courses]:not(:disabled)")?.focus();
            return;
        }
        await manage(action, data, button);
    });
    parent.append(node);
}

async function manage(action, data, button) {
    notice.textContent = "";
    button.disabled = true;
    try {
        const result = await api(`/api/capr/manage/${action}`, data);
        if (action === "device") expandedDevice = result.id;
        notice.textContent = {
            classroom: "Classroom added.",
            device: data.guid && !data.name ? "Device moved." : "Device registered. Sensor settings are ready to copy.",
            teacher: "Teacher invited.",
            student: "Student enrolled. Share their setup link to finish.",
            enroll: result.added ? "Student enrolled." : "The student was already in those classes.",
            unenroll: "Enrollment removed.",
            class: "Class created.",
            slot: "Class time added.",
            schedule: result.added ? `Saved ${result.added} time slots.` : "These time slots are already on the schedule.",
            "remove-slot": "Class time removed.",
            alarm: "Alarm created. It will check the next reading.",
            "remove-alarm": "Alarm removed.",
            "sms-gateway": "SMS delivery updated.",
            "reissue-setup": "New setup link created. The old one no longer works.",
        }[action] || "Saved.";
        if (result.invite) showInvite(result.invite);
        await refresh();
    } catch (error) {
        notice.textContent = error.message;
    } finally {
        button.disabled = false;
    }
}

function rowList(panel, rows, describe, action, extra) {
    if (!rows.length) {
        panel.append(empty("Nothing here yet."));
        return;
    }
    const list = element("ul");
    list.className = "record-list";
    for (const row of rows) {
        const description = describe(row);
        const item = element("li");
        item.append(element("span", description));
        const controls = element("div");
        controls.className = "actions";
        if (extra) extra(controls, row);
        if (action) {
            const remove = element("button", "Remove");
            remove.type = "button";
            remove.className = "quiet";
            remove.setAttribute("aria-label", `Remove ${description}`);
            remove.addEventListener("click", () => {
                if (window.confirm(`Remove ${description}?`)) manage(action, { id: row.id }, remove);
            });
            controls.append(remove);
        }
        if (controls.childElementCount) item.append(controls);
        list.append(item);
    }
    panel.append(list);
}

function slotTime(slot) {
    const minutes = 510 + slot * 20;
    return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function checkboxGroup(name, title, options) {
    const group = element("fieldset");
    group.className = "choices";
    group.append(element("legend", title));
    for (const [value, label] of options) {
        const choice = element("label");
        const input = element("input");
        input.type = "checkbox";
        input.name = name;
        input.value = value;
        choice.append(input, element("span", label));
        group.append(choice);
    }
    return group;
}

function showInvite(invite) {
    const title = element("h2", `Setup link for ${invite.name}`);
    title.id = "setup-link-title";
    const expires = new Date(invite.expires).toLocaleString([], { timeZone: "Europe/Istanbul", dateStyle: "medium", timeStyle: "short" });
    inviteContent.replaceChildren(title, element("p", "Share this link privately. They’ll choose their own password. The link works once."),
        element("p", `Expires ${expires} Istanbul time.`));
    copySetting(inviteContent, `${location.origin}/#setup=${encodeURIComponent(invite.token)}`, "Copy setup link");
    if (!inviteDialog.open) inviteDialog.showModal();
}

function heading(title, description, eyebrow = "") {
    const header = element("div");
    header.className = "page-heading";
    if (eyebrow) {
        const kicker = element("p", eyebrow);
        kicker.className = "eyebrow";
        header.append(kicker);
    }
    header.append(element("h1", title), element("p", description));
    return header;
}

function grid(parent) {
    const layout = element("div");
    layout.className = "grid";
    parent.append(layout);
    return layout;
}

function subnav(parent, pages, selected, render) {
    const buttons = element("div");
    buttons.className = "subnav";
    const content = element("div");
    parent.append(buttons, content);
    const choose = (page) => {
        for (const button of buttons.children) button.setAttribute("aria-pressed", String(button.textContent === page));
        content.replaceChildren();
        render(content, page);
    };
    for (const page of pages) {
        const button = element("button", page);
        button.type = "button";
        button.addEventListener("click", () => choose(page));
        buttons.append(button);
    }
    choose(selected);
}

function reissueLink(parent, user) {
    const button = element("button", "New setup link");
    button.type = "button";
    button.className = "quiet";
    button.addEventListener("click", () => void manage("reissue-setup", { user }, button));
    parent.append(button);
}

function overview(parent, data, navigate) {
    parent.append(heading(data.name ? `Welcome, ${data.name}` : "Classroom overview",
        "Check the latest air reading and recent averages.", data.role === "engineer" ? "Engineering" : "Teaching"));
    const readings = section(parent, "Room readings");
    if (!data.rooms.length) {
        readings.append(empty(data.role === "engineer" ? "Add your first classroom to start monitoring it."
            : "No classrooms are assigned to you yet."));
        if (data.role === "engineer") {
            const setup = element("button", "Go to setup");
            setup.type = "button";
            setup.addEventListener("click", () => navigate("Setup"));
            readings.append(setup);
        }
        return;
    }
    const controls = element("div");
    controls.className = "controls";
    const roomField = field("room", "Classroom", optionList(data.rooms));
    const select = roomField.querySelector("select");
    select.value = data.rooms.some((room) => room.id === selectedRoom) ? selectedRoom : data.rooms[0].id;
    const details = element("div");
    const update = element("button", "Refresh readings");
    update.type = "button";
    update.className = "quiet";
    controls.append(roomField, update);
    readings.append(controls, details);

    const load = async (showLoading = false) => {
        const room = select.value;
        if (showLoading) details.replaceChildren(empty("Loading readings…"));
        try {
            const result = await api(`/api/capr/classrooms/${encodeURIComponent(room)}/readings`);
            if (!details.isConnected || select.value !== room) return;
            const readingTime = result.reading ? new Date(result.reading.at.replace(" ", "T")) : null;
            const timestamp = readingTime
                ? `Last received ${readingTime.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" })} Istanbul time`
                : "Waiting for sensor data";
            details.replaceChildren(element("p", timestamp), element("h3", "Latest reading"),
                metricList(result.reading?.values), element("h3", "Rolling 10-minute average"), metricList(result.average));
        } catch (error) {
            if (details.isConnected && select.value === room) details.replaceChildren(empty(error.message));
        }
    };
    select.addEventListener("change", () => { selectedRoom = select.value; void load(true); });
    update.addEventListener("click", () => load(true));
    const poll = async () => {
        if (!details.isConnected) return;
        await load();
        if (details.isConnected) refreshTimer = setTimeout(poll, 15000);
    };
    void load(true);
    refreshTimer = setTimeout(poll, 15000);
}

function schedulePage(parent, data, roomName, className) {
    parent.append(heading("Weekly schedule", "Pick a start and end time. A block can repeat on multiple days."));
    const layout = grid(parent);
    const schedule = section(layout, "Class timetable");
    const dayOptions = [1, 2, 3, 4, 5, 6, 0].map((day) => [day, days[day]]);
    const dayField = field("day", "Show day", [["", "All days"], ...dayOptions], true);
    const select = dayField.querySelector("select");
    select.value = scheduleDay;
    const list = element("div");
    schedule.append(dayField, list);
    const show = () => {
        scheduleDay = select.value;
        list.replaceChildren();
        const slots = scheduleDay === "" ? data.slots : data.slots.filter((slot) => `${slot.weekday}` === scheduleDay);
        if (!slots.length) list.append(empty("No classes on this schedule."));
        for (const [day, label] of dayOptions) {
            const entries = slots.filter((slot) => slot.weekday === day);
            if (!entries.length) continue;
            list.append(element("h3", label));
            rowList(list, entries, (slot) => `${slotTime(slot.slot)}–${slotTime(slot.slot + 1)} · ${className(slot.course)} · ${roomName(slot.room)}`,
                data.role === "engineer" ? "remove-slot" : "");
        }
    };
    select.addEventListener("change", show);
    show();
    if (data.role === "engineer") {
        const add = section(layout, "Schedule classes");
        if (data.classes.length && data.rooms.length) {
            add.append(element("p", "Add one or more blocks, then save them together."));
            scheduleForm(add, data, dayOptions);
        } else {
            add.append(empty("Create a classroom and class in Setup first."));
        }
    }
}

function scheduleForm(parent, data, daysOfWeek) {
    const editor = element("form");
    const blocks = element("div");
    const actions = element("div");
    actions.className = "actions";
    const add = element("button", "Add another block");
    add.type = "button";
    add.className = "quiet";
    const save = element("button", "Save schedule");
    actions.append(add, save);
    editor.append(blocks, actions);
    parent.append(editor);

    const syncBlocks = () => {
        for (const [index, block] of [...blocks.children].entries()) {
            block.querySelector("legend").textContent = `Block ${index + 1}`;
            block.querySelector("button").hidden = blocks.children.length === 1;
        }
        add.disabled = blocks.children.length >= 10;
    };
    const append = () => {
        const block = element("fieldset");
        block.className = "schedule-block";
        const times = element("div");
        times.className = "time-fields";
        const startField = field("start", "Starts at", Array.from({ length: 26 }, (_, i) => [i, slotTime(i)]));
        const endField = field("end", "Ends at", []);
        const start = startField.querySelector("select");
        const end = endField.querySelector("select");
        const chooseEnd = () => {
            end.disabled = start.value === "";
            end.replaceChildren();
            if (end.disabled) {
                end.append(element("option", "Select a start time first"));
                return;
            }
            for (let i = Number(start.value) + 1; i <= 26; i++) {
                const option = element("option", slotTime(i));
                option.value = i;
                end.append(option);
            }
        };
        start.addEventListener("change", chooseEnd);
        chooseEnd();
        times.append(startField, endField);
        const remove = element("button", "Remove block");
        remove.type = "button";
        remove.className = "quiet";
        remove.addEventListener("click", () => { block.remove(); syncBlocks(); });
        block.append(element("legend"), field("course", "Class", optionList(data.classes)),
            field("room", "Classroom", optionList(data.rooms)), checkboxGroup("day", "Repeat on", daysOfWeek),
            times, remove);
        if (data.classes.length === 1) block.querySelector("[name=course]").value = data.classes[0].id;
        if (data.rooms.length === 1) block.querySelector("[name=room]").value = data.rooms[0].id;
        blocks.append(block);
        syncBlocks();
    };
    append();
    add.addEventListener("click", append);
    editor.addEventListener("submit", (event) => {
        event.preventDefault();
        const entries = [...blocks.children].map((block) => ({
            course: block.querySelector("[name=course]").value,
            room: block.querySelector("[name=room]").value,
            days: [...block.querySelectorAll("[name=day]:checked")].map((day) => Number(day.value)),
            start: Number(block.querySelector("[name=start]").value),
            end: Number(block.querySelector("[name=end]").value),
        }));
        const missing = entries.findIndex((entry) => !entry.days.length);
        if (missing !== -1) {
            notice.textContent = `Choose at least one day for Block ${missing + 1}.`;
            blocks.children[missing].querySelector("[name=day]").focus();
            return;
        }
        void manage("schedule", { entries }, save);
    });
}

function studentsPage(parent, data, className, navigate) {
    parent.append(heading("Students", "Invite a new student or enroll someone who already has an account."));
    const layout = grid(parent);
    const people = section(layout, "Current enrollments");
    const invited = new Set();
    rowList(people, data.enrollments, (row) => `${row.name} · ${className(row.course)}${row.pending ? " · Setup pending" : ""}`,
        "unenroll", (actions, row) => {
            if (row.pending && !invited.has(row.user)) {
                invited.add(row.user);
                reissueLink(actions, row.user);
            }
        });
    const add = section(layout, "Invite or assign");
    const engineer = data.role === "engineer";
    const classes = data.classes.map((course) => [
        course.id,
        engineer ? `${course.name} · ${data.teachers.find((teacher) => teacher.id === course.teacher)?.name || "Teacher"}` : course.name,
    ]);
    if (classes.length) {
        const assign = engineer ? "Assign classes" : "Enroll existing";
        const pages = ["Invite new", assign];
        const initial = pages.includes(studentPanel) ? studentPanel : engineer && data.students.length ? assign : "Invite new";
        subnav(add, pages, initial, (content, page) => {
            studentPanel = page;
            const chosen = checkboxGroup("courses", "Classes (select one or more)", classes);
            if (page === "Invite new") {
                if (classes.length === 1) chosen.querySelector("input").checked = true;
                content.append(element("p", "Enter the student’s details, then share their one-time password setup link."));
                form(content, "student", "Create setup link", [
                    field("name", "Student name", "text"), field("email", "Student email", "email"), chosen,
                ]);
            } else if (engineer) {
                assignStudentClasses(content, data, chosen);
            } else {
                content.append(element("p", "Add the student to another class using the email they already sign in with."));
                form(content, "enroll", "Enroll student", [field("email", "Student email", "email"), chosen]);
            }
        });
    } else {
        add.append(empty(engineer ? "Create a class in Setup before enrolling students."
            : "You don’t have any classes yet. Ask an engineer to assign one to you."));
        if (engineer) {
            const setup = element("button", "Go to class setup");
            setup.type = "button";
            setup.addEventListener("click", () => { setupPageName = "Teachers and classes"; navigate("Setup"); });
            add.append(setup);
        }
    }
}

function assignStudentClasses(parent, data, chosen) {
    if (!data.students.length) {
        parent.append(empty("No student accounts yet. Use Invite new first."));
        return;
    }
    const student = field("student", "Student", data.students.map(({ id, name, email }) => [id, `${name} (${email})`]));
    const select = student.querySelector("select");
    if (data.students.some((account) => account.id === selectedStudent)) select.value = selectedStudent;
    const status = element("p");
    status.className = "muted";
    parent.append(status);
    form(parent, "enroll", "Assign selected classes", [student, chosen]);
    const submit = parent.querySelector("form button[type=submit], form button");
    const update = () => {
        selectedStudent = select.value;
        const assigned = new Set(data.enrollments.filter((row) => row.user === selectedStudent).map((row) => row.course));
        const inputs = [...chosen.querySelectorAll("input")];
        for (const input of inputs) {
            const assignedHere = assigned.has(input.value);
            input.checked = assignedHere;
            input.disabled = !selectedStudent || assignedHere;
        }
        submit.disabled = !selectedStudent || inputs.every((input) => input.disabled);
        status.textContent = !selectedStudent ? "Select a student to see their current classes."
            : assigned.size ? "Checked, unavailable classes are already assigned. Select any additional classes."
                : "This student has no classes yet. Select the classes to assign.";
    };
    select.addEventListener("change", update);
    update();
}

function alarmsPage(parent, data, roomName, navigate) {
    parent.append(heading("My alarms", "Get a notification when a fresh reading reaches your limit."));
    const layout = grid(parent);
    const alarms = section(layout, "Active rules");
    rowList(alarms, data.alarms, (alarm) =>
        `${roomName(alarm.room)} · ${labels[alarm.metric]} ≥ ${alarm.threshold} · ${alarm.channel}`, "remove-alarm");
    const add = section(layout, "Create an alarm");
    const channels = [["email", "Email"], ["sms", data.smsReady ? "SMS" : "SMS (gateway required)"],
        ["both", data.smsReady ? "Email and SMS" : "Email and SMS (gateway required)"]];
    const channelField = field("channel", "Send by", channels);
    const channel = channelField.querySelector("select");
    channel.value = "email";
    if (!data.smsReady) {
        channel.querySelector('[value="sms"]').disabled = true;
        channel.querySelector('[value="both"]').disabled = true;
    }
    if (data.rooms.length) {
        add.append(element("p", "An alert sends once per breach. It re-arms after CO₂ falls more than 75 ppm below your limit, or temperature falls more than 3 °C below it."));
        form(add, "alarm", "Create alarm", [field("room", "Classroom", optionList(data.rooms)),
            field("metric", "Measurement", [["CO2", labels.CO2], ["T", labels.T]]),
            field("threshold", "Notify at or above", "number"), channelField]);
    } else {
        add.append(empty("You need an assigned classroom before you can create an alarm."));
    }
    if (!data.smsReady) {
        add.append(empty(data.role === "engineer"
            ? "Set your phone number and assign an SMS gateway to enable SMS."
            : "Ask your engineer to configure your phone number and SMS gateway. Email alerts are available in the meantime."));
        if (data.role === "engineer") {
            const setup = element("button", "Open SMS settings");
            setup.type = "button";
            setup.className = "quiet";
            setup.addEventListener("click", () => { setupPageName = "SMS delivery"; navigate("Setup"); });
            add.append(setup);
        }
    }
}

function copySetting(parent, value, label) {
    const block = element("pre", value);
    const copy = element("button", label);
    copy.type = "button";
    copy.className = "quiet";
    copy.addEventListener("click", async () => {
        try {
            await navigator.clipboard.writeText(value);
            copy.textContent = "Copied";
        } catch {
            const range = document.createRange();
            range.selectNodeContents(block);
            const selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(range);
            copy.textContent = "Text selected";
        }
    });
    parent.append(block, copy);
}

function sensorSettings(parent, device, room) {
    const details = element("details");
    details.open = device.id === expandedDevice;
    details.append(element("summary", "Sensor settings"));
    const topic = `capr/v1/classrooms/${room.guid}/devices/${device.guid}/telemetry`;
    copySetting(details, `CLASSROOM_ID=${room.guid}\nSENSOR_ID=${device.guid}`, "Copy sensor IDs");
    details.append(element("h4", "Broker publish topic"));
    copySetting(details, `MQTT_PUBLISH_TOPIC=${topic}`, "Copy publish topic");
    parent.append(details);
}

function setupPage(parent, data, roomName) {
    parent.append(heading("Engineering setup", "Set up rooms and sensors, invite teachers, and configure SMS delivery."));
    subnav(parent, ["Rooms and devices", "Teachers and classes", "SMS delivery"], setupPageName, (panel, page) => {
        setupPageName = page;
        if (page === "Rooms and devices") roomsAndDevices(panel, data, roomName);
        if (page === "Teachers and classes") teachersAndClasses(panel, data);
        if (page === "SMS delivery") smsSettings(panel, data);
    });
}

function roomsAndDevices(parent, data, roomName) {
    const layout = grid(parent);
    const rooms = optionList(data.rooms);
    const classroomPanel = section(layout, "Classrooms");
    form(classroomPanel, "classroom", "Add classroom", [
        field("name", "Classroom name", "text"), field("faculty", "Faculty", "text"), existingGuid("Classroom GUID"),
    ]);

    const devicePanel = section(layout, "Devices");
    let roomField;
    rowList(classroomPanel, data.rooms, (room) => room.name, "", (actions, room) => {
        const button = element("button", "Add device here");
        button.type = "button";
        button.className = "quiet";
        button.addEventListener("click", () => {
            deviceRoom = room.id;
            roomField.value = room.id;
            devicePanel.querySelector("[name=name]").focus();
        });
        actions.append(button);
    });
    if (rooms.length) {
        devicePanel.append(element("p", "Name the sensor, choose its classroom, and copy the resulting settings to the sensor."));
        const destination = field("room", "Classroom", rooms);
        roomField = destination.querySelector("select");
        if (data.rooms.some((room) => room.id === deviceRoom)) roomField.value = deviceRoom;
        else if (rooms.length === 1) roomField.value = rooms[0][0];
        roomField.addEventListener("change", () => { deviceRoom = roomField.value; });
        form(devicePanel, "device", "Register device", [
            field("name", "Device name", "text"), destination, existingGuid("Device GUID"),
        ]);
    } else {
        devicePanel.append(empty("Add a classroom to register its first device."));
    }
    for (const device of data.devices) {
        const entry = element("article");
        entry.className = "device";
        const name = device.name || `Device ${device.guid.slice(-8)}`;
        entry.append(element("h3", name), element("p", roomName(device.room)));
        const room = data.rooms.find((candidate) => candidate.id === device.room);
        if (room) sensorSettings(entry, device, room);
        devicePanel.append(entry);
    }
    if (rooms.length && data.devices.length) {
        const move = element("details");
        move.append(element("summary", "Move an existing device"));
        form(move, "device", "Move device", [field("guid", "Device", data.devices.map((device) =>
            [device.guid, `${device.name || device.guid} · ${roomName(device.room)}`])),
        field("room", "New classroom", rooms)]);
        devicePanel.append(move);
    }
}

function teachersAndClasses(parent, data) {
    const layout = grid(parent);
    const teacherPanel = section(layout, "Invite a teacher");
    teacherPanel.append(element("p", "Share the setup link with the teacher. They’ll set their own password."));
    form(teacherPanel, "teacher", "Create setup link", [
        field("name", "Teacher name", "text"), field("email", "Email", "email"),
        field("room", "Private room (optional)", [["", "None"], ...optionList(data.rooms)], true),
    ]);
    rowList(teacherPanel, data.teachers, (teacher) => `${teacher.name}${teacher.pending ? " · Setup pending" : ""}`,
        "", (actions, teacher) => { if (teacher.pending) reissueLink(actions, teacher.id); });

    const classPanel = section(layout, "Classes");
    if (data.teachers.length) {
        form(classPanel, "class", "Add class", [
            field("name", "Class name", "text"), field("teacher", "Teacher", optionList(data.teachers)),
        ]);
        classPanel.append(element("p", "Use Schedule to give a class its weekly time slots."));
    } else {
        classPanel.append(empty("Create a teacher before adding a class."));
    }
    rowList(classPanel, data.classes, (course) =>
        `${course.name} · ${data.teachers.find((teacher) => teacher.id === course.teacher)?.name || "Teacher"}`);
}

function smsSettings(parent, data) {
    const card = section(parent, "SMS delivery");
    card.append(element("p", "Choose the gateway that sends the text and enter the recipient’s phone number in international format. One gateway can send to several recipients."));
    if (!data.smsGateways.length) {
        card.append(empty("No SMS gateway is registered. Create the gateway’s device account in PocketBase first."));
        const admin = element("a", "Open PocketBase admin");
        admin.href = location.hostname === "sincap.dev" ? "https://dev.sincap.dev/_/" : "/_/";
        card.append(admin);
        return;
    }
    const account = field("user", "Recipient account", optionList(data.smsRecipients));
    const gateway = field("gateway", "SMS gateway", [["", "None"], ...optionList(data.smsGateways)], true);
    const number = field("number", "Recipient phone number", "tel", true);
    const accountSelect = account.querySelector("select");
    const gatewaySelect = gateway.querySelector("select");
    const numberInput = number.querySelector("input");
    numberInput.placeholder = "+905001234567";
    numberInput.pattern = "\\+[1-9][0-9]{1,14}";
    numberInput.maxLength = 16;
    const updateNumber = () => {
        numberInput.required = Boolean(gatewaySelect.value);
        numberInput.disabled = !gatewaySelect.value;
        if (!gatewaySelect.value) numberInput.value = "";
    };
    accountSelect.addEventListener("change", () => {
        const recipient = data.smsRecipients.find((user) => user.id === accountSelect.value);
        gatewaySelect.value = recipient?.gateway || "";
        numberInput.value = recipient?.number || "";
        updateNumber();
    });
    gatewaySelect.addEventListener("change", updateNumber);
    updateNumber();
    form(card, "sms-gateway", "Save SMS assignment", [account, gateway, number]);
    rowList(card, data.smsRecipients.filter((user) => user.gateway), (user) =>
        `${user.name} · ${user.number || "No phone number"} · ${data.smsGateways.find((item) => item.id === user.gateway)?.name || "Assigned gateway"}`);
}

function renderSchool(data) {
    const pages = ["Overview", "Schedule", "Students", "Alarms"];
    if (data.role === "engineer") pages.push("Setup");
    if (!pages.includes(currentPage)) currentPage = "Overview";
    const nav = element("nav");
    nav.setAttribute("aria-label", "Dashboard");
    const content = element("div");
    const buttons = new Map();
    const roomName = (id) => data.rooms.find((room) => room.id === id)?.name || "Classroom";
    const className = (id) => data.classes.find((course) => course.id === id)?.name || "Class";
    const navigate = (page) => {
        currentPage = page;
        for (const [name, button] of buttons) {
            if (name === page) button.setAttribute("aria-current", "page");
            else button.removeAttribute("aria-current");
        }
        clearTimeout(refreshTimer);
        content.replaceChildren();
        switch (page) {
            case "Overview": overview(content, data, navigate); break;
            case "Schedule": schedulePage(content, data, roomName, className); break;
            case "Students": studentsPage(content, data, className, navigate); break;
            case "Alarms": alarmsPage(content, data, roomName, navigate); break;
            case "Setup": setupPage(content, data, roomName); break;
        }
    };
    for (const page of pages) {
        const button = element("button", page);
        button.type = "button";
        button.addEventListener("click", () => navigate(page));
        buttons.set(page, button);
        nav.append(button);
    }
    dashboard.append(nav, content);
    navigate(currentPage);
}

function renderStudent(data) {
    dashboard.append(heading(data.active ? data.active.classroom : "Your classroom",
        data.active ? data.active.course : "Classroom readings appear during your scheduled class.", "Student dashboard"));
    const panel = section(dashboard, "Current conditions");
    if (!data.active) {
        panel.append(empty("You don’t have an active class right now."));
        return;
    }
    panel.append(element("p", "Rolling 10-minute average, starting no earlier than your class."),
        metricList(data.active.average));
    expiryTimer = setTimeout(() => {
        dashboard.replaceChildren();
        section(dashboard, "Current classroom").append(element("p", "Class has ended."));
    }, Math.max(0, new Date(data.active.expiresAt).getTime() - Date.now()));
}

async function refresh() {
    const requestToken = token;
    const data = await api("/api/capr/dashboard");
    if (token !== requestToken) return;
    clearTimeout(refreshTimer);
    clearTimeout(expiryTimer);
    dashboard.replaceChildren();
    login.hidden = true;
    accountSetup.hidden = true;
    logout.hidden = false;
    dashboard.hidden = false;
    if (data.role === "student") {
        renderStudent(data);
        refreshTimer = setTimeout(() => refresh().catch((error) => { notice.textContent = error.message; }), 15000);
    } else {
        renderSchool(data);
    }
}

function signOut() {
    token = "";
    sessionStorage.removeItem("capr-token");
    clearTimeout(refreshTimer);
    clearTimeout(expiryTimer);
    currentPage = "Overview";
    selectedRoom = "";
    expandedDevice = "";
    setupPageName = "Rooms and devices";
    deviceRoom = "";
    studentPanel = "";
    selectedStudent = "";
    if (inviteDialog.open) inviteDialog.close();
    dashboard.replaceChildren();
    dashboard.hidden = true;
    logout.hidden = true;
    accountSetup.hidden = true;
    login.hidden = false;
}

async function signIn(email, password) {
    const auth = await api("/api/collections/users/auth-with-password", { identity: email, password });
    token = auth.token;
    sessionStorage.setItem("capr-token", token);
    await refresh();
}

logout.addEventListener("click", signOut);
inviteDialog.addEventListener("close", () => inviteContent.replaceChildren());
document.querySelector("#login-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const formNode = event.currentTarget;
    notice.textContent = "";
    try {
        await signIn(data.get("email"), data.get("password"));
        formNode.reset();
    } catch (error) {
        notice.textContent = error.message;
    }
});

function linkToken() {
    return new URLSearchParams(location.hash.slice(1)).get("setup");
}

document.querySelector("#password-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const formNode = event.currentTarget;
    const data = new FormData(formNode);
    if (data.get("password") !== data.get("confirm")) {
        notice.textContent = "The passwords don’t match.";
        return;
    }
    const button = formNode.querySelector("button");
    button.disabled = true;
    try {
        const result = await api("/api/capr/account/setup", { token: linkToken(), password: data.get("password") });
        history.replaceState(null, "", location.pathname + location.search);
        formNode.reset();
        accountSetup.hidden = true;
        login.hidden = false;
        notice.textContent = "Password set. Use it to sign in next time.";
        await signIn(result.email, data.get("password"));
    } catch (error) {
        notice.textContent = error.message;
    } finally {
        button.disabled = false;
    }
});

function openSetupLink() {
    if (!linkToken()) return false;
    signOut();
    login.hidden = true;
    accountSetup.hidden = false;
    accountSetup.querySelector("input").focus();
    return true;
}

window.addEventListener("hashchange", openSetupLink);
if (!openSetupLink() && token) refresh().catch((error) => { notice.textContent = error.message; });
