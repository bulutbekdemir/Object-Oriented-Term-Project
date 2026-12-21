migrate((app) => {
    const users = app.findCollectionByNameOrId("users");
    users.createRule = null;
    app.save(users);

    const workers = new Collection({
        type: "auth",
        name: "telemetry_workers",
    });
    app.save(workers);

    const workerOnly = `@request.auth.id != "" && @request.auth.collectionId = "${workers.id}"`;
    const guidPattern = "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$";

    const classrooms = new Collection({
        type: "base",
        name: "classrooms",
        listRule: workerOnly,
        viewRule: workerOnly,
        fields: [
            { type: "text", name: "guid", required: true, pattern: guidPattern },
            { type: "text", name: "name", required: true },
            { type: "text", name: "faculty", required: true },
        ],
        indexes: ["CREATE UNIQUE INDEX idx_classrooms_guid ON classrooms (guid)"],
    });
    app.save(classrooms);

    const devices = new Collection({
        type: "base",
        name: "devices",
        listRule: workerOnly,
        viewRule: workerOnly,
        fields: [
            { type: "text", name: "guid", required: true, pattern: guidPattern },
            { type: "relation", name: "classroom", collectionId: classrooms.id, required: true, maxSelect: 1 },
        ],
        indexes: ["CREATE UNIQUE INDEX idx_devices_guid ON devices (guid)"],
    });
    app.save(devices);

    app.save(new Collection({
        type: "base",
        name: "readings",
        listRule: workerOnly,
        viewRule: workerOnly,
        createRule: workerOnly,
        fields: [
            { type: "relation", name: "device", collectionId: devices.id, required: true, maxSelect: 1 },
            { type: "relation", name: "classroom", collectionId: classrooms.id, required: true, maxSelect: 1 },
            { type: "text", name: "message_id", required: true },
            { type: "date", name: "observed_at", required: true },
            { type: "json", name: "payload", required: true },
        ],
        indexes: [
            "CREATE UNIQUE INDEX idx_readings_device_message ON readings (device, message_id)",
            "CREATE INDEX idx_readings_classroom_observed ON readings (classroom, observed_at)",
        ],
    }));
}, (app) => {
    for (const name of ["readings", "devices", "classrooms", "telemetry_workers"]) {
        app.delete(app.findCollectionByNameOrId(name));
    }
    const users = app.findCollectionByNameOrId("users");
    users.createRule = "";
    app.save(users);
});
