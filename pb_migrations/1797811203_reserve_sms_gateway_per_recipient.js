migrate((app) => {
    const users = app.findCollectionByNameOrId("users");
    // A board sends to its configured fixed number; two account owners must not share it.
    users.addIndex("idx_users_sms_recipient_gateway", true, "sms_gateway", "sms_gateway <> ''");
    app.save(users);
}, (app) => {
    const users = app.findCollectionByNameOrId("users");
    users.removeIndex("idx_users_sms_recipient_gateway");
    app.save(users);
});
