routerAdd("POST", "/api/capr/account/setup", (e) => {
    const { token, password } = e.requestInfo().body;
    if (typeof token !== "string" || !/^[A-Za-z0-9]{48}$/.test(token)) {
        throw new BadRequestError("This setup link is invalid, expired, or already used.");
    }
    if (typeof password !== "string" || password.length < 10 || password.length > 72 || !password.trim()) {
        throw new BadRequestError("Choose a password with 10 to 72 characters.");
    }
    let email;
    e.app.runInTransaction((app) => {
        const users = app.findRecordsByFilter("users", "setup_token_hash = {:hash} && setup_expires > {:now}",
            "", 1, 0, { hash: $security.sha256(token), now: new Date().toISOString().replace("T", " ") });
        const user = users[0];
        if (!user) throw new BadRequestError("This setup link is invalid, expired, or already used.");
        user.setPassword(password);
        user.set("setup_token_hash", "");
        user.set("setup_expires", "");
        app.save(user);
        email = user.email();
    });
    return e.json(200, { email });
}, $apis.bodyLimit(1024));
