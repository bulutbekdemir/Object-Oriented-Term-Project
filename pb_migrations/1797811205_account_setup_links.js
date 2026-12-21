migrate((app) => {
    const users = app.findCollectionByNameOrId("users");
    users.fields.add(
        new TextField({ name: "setup_token_hash", max: 64, hidden: true }),
        new DateField({ name: "setup_expires" })
    );
    const existingRule = String(users.authRule ?? "").trim();
    users.authRule = existingRule ? `(${existingRule}) && setup_token_hash = ''` : "setup_token_hash = ''";
    users.addIndex("idx_users_setup_token", true, "setup_token_hash", "setup_token_hash <> ''");
    app.save(users);
});
