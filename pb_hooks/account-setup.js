function issue(app, user) {
    const token = $security.randomString(48);
    const expires = new Date(Date.now() + 48 * 3600000).toISOString();
    user.set("setup_token_hash", $security.sha256(token));
    user.set("setup_expires", expires.replace("T", " "));
    app.save(user);
    return { token, expires, name: user.getString("name") };
}

module.exports = { issue };
