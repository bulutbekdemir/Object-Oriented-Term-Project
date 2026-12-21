migrate((app) => {
    const devices = new Collection({ type: "auth", name: "sms_devices" });
    const senders = new Collection({ type: "auth", name: "sms_senders" });
    app.save(devices);
    app.save(senders);

    app.save(new Collection({
        type: "base",
        name: "sms_jobs",
        fields: [
            { type: "relation", name: "gateway", collectionId: devices.id, required: true, maxSelect: 1 },
            { type: "relation", name: "sender", collectionId: senders.id, required: true, maxSelect: 1 },
            { type: "text", name: "request_key", required: true, max: 100 },
            { type: "text", name: "message", required: true, max: 160 },
            { type: "select", name: "state", required: true, maxSelect: 1,
                values: ["queued", "claimed", "submitted", "failed", "unknown"] },
            { type: "text", name: "attempt", max: 36 },
            { type: "text", name: "modem_reference", max: 3 },
            { type: "autodate", name: "created", onCreate: true },
            { type: "autodate", name: "updated", onCreate: true, onUpdate: true },
        ],
        indexes: [
            "CREATE UNIQUE INDEX idx_sms_jobs_request ON sms_jobs (sender, request_key)",
            "CREATE INDEX idx_sms_jobs_pending ON sms_jobs (gateway, state, created)",
            "CREATE INDEX idx_sms_jobs_quota ON sms_jobs (gateway, created)",
        ],
    }));
}, (app) => {
    for (const name of ["sms_jobs", "sms_senders", "sms_devices"]) {
        app.delete(app.findCollectionByNameOrId(name));
    }
});
