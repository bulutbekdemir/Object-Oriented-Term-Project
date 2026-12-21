migrate((app) => {
    const users = app.findCollectionByNameOrId("users");
    const rooms = app.findCollectionByNameOrId("classrooms");
    const gateways = app.findCollectionByNameOrId("sms_devices");
    const relation = (name, collection, required = true) =>
        ({ type: "relation", name, collectionId: collection.id, maxSelect: 1, required });
    const text = (name, max) => ({ type: "text", name, max, required: true });
    const select = (name, values) => ({ type: "select", name, values, maxSelect: 1, required: true });
    const number = (name, options = {}) => ({ type: "number", name, ...options });
    const create = (name, fields, indexes = []) => {
        const collection = new Collection({ name, type: "base", fields, indexes });
        app.save(collection);
        return collection;
    };

    users.fields.add(
        new SelectField(select("role", ["student", "teacher", "engineer"])),
        new RelationField(relation("room", rooms, false)),
        new RelationField(relation("sms_gateway", gateways, false))
    );
    users.updateRule = null;
    app.save(users);
    const readings = app.findCollectionByNameOrId("readings");
    readings.createRule = null;
    app.save(readings);

    const classes = create("classes", [text("name", 100), relation("teacher", users)],
        ["CREATE UNIQUE INDEX idx_classes_teacher_name ON classes (teacher, name COLLATE NOCASE)"]);
    create("class_slots", [
        relation("course", classes), relation("classroom", rooms),
        number("weekday", { onlyInt: true, min: 0, max: 6 }),
        number("slot", { onlyInt: true, min: 0, max: 25 }),
    ], ["CREATE UNIQUE INDEX idx_class_slots_room_time ON class_slots (classroom, weekday, slot)"]);
    create("enrollments", [relation("course", classes), relation("student", users)],
        ["CREATE UNIQUE INDEX idx_enrollments_course_student ON enrollments (course, student)"]);

    const alarms = create("alarms", [
        relation("owner", users), relation("classroom", rooms),
        select("metric", ["CO2", "T"]), number("threshold"),
        select("channel", ["email", "sms", "both"]),
        { type: "bool", name: "latched" },
        { type: "bool", name: "disabled" },
        { type: "date", name: "last_observed_at" },
        number("revision", { onlyInt: true, min: 0 }),
        { type: "autodate", name: "created", onCreate: true },
    ], ["CREATE INDEX idx_alarms_classroom ON alarms (classroom)"]);

    create("alarm_notifications", [
        relation("alarm", alarms), text("destination", 254), text("message", 160),
        select("channel", ["email", "sms"]),
        select("state", ["queued", "sending", "sent", "failed", "unknown"]),
        { type: "date", name: "claimed_at" },
        { type: "autodate", name: "created", onCreate: true },
    ], ["CREATE INDEX idx_alarm_notifications_state ON alarm_notifications (state, created)"]);
});
