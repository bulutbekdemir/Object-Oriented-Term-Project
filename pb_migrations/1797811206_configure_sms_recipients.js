migrate((app) => {
    const phoneField = (name) => new TextField({ name, max: 16, pattern: "^\\+[1-9][0-9]{1,14}$" });
    const users = app.findCollectionByNameOrId("users");
    users.fields.add(phoneField("sms_number"));
    // A gateway can serve several recipients once the destination belongs to each job.
    users.removeIndex("idx_users_sms_recipient_gateway");
    app.save(users);

    const notifications = app.findCollectionByNameOrId("alarm_notifications");
    notifications.fields.add(phoneField("sms_number"));
    app.save(notifications);

    const jobs = app.findCollectionByNameOrId("sms_jobs");
    jobs.fields.add(phoneField("destination_number"));
    app.save(jobs);
});
