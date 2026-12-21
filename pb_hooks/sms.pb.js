routerAdd("POST", "/send", (e) => {
    const sms = require(`${__hooks}/sms.js`);
    const { gateway, key, message, to } = e.requestInfo().body;
    sms.checkId(gateway);
    const number = to == null ? "" : to;
    if (typeof number !== "string" || (number && !/^\+[1-9][0-9]{1,14}$/.test(number))) {
        throw new BadRequestError("Invalid SMS destination number.");
    }
    // A printable GSM-7 subset that is also safe for AT text mode (one segment).
    if (typeof key !== "string" || key.length > 100 || /[^a-zA-Z0-9_.:-]/.test(key) || !key.length ||
        typeof message !== "string" || message.length > 160 || !message.trim() ||
        /[^a-zA-Z0-9 !"%&'()*+,\-./:;<=>?_]/.test(message)) {
        throw new BadRequestError("Invalid request key or SMS text.");
    }

    let result;
    let created = false;
    e.app.runInTransaction((app) => {
        const sender = e.auth.id;
        const existing = app.findRecordsByFilter("sms_jobs", "sender = {:sender} && request_key = {:key}",
            "", 1, 0, { sender, key })[0];
        if (existing) {
            if (existing.getString("gateway") !== gateway || existing.getString("message") !== message ||
                existing.getString("destination_number") !== number) {
                throw new ApiError(409, "Request key already used with different data.");
            }
            result = sms.publicStatus(existing);
            return;
        }

        app.findRecordById("sms_devices", gateway);
        const now = Date.now();
        for (const [hours, limit] of [[1, 6], [24, 30]]) {
            const since = new Date(now - hours * 3600000).toISOString().replace("T", " ");
            const recent = app.findRecordsByFilter("sms_jobs", "gateway = {:gateway} && created >= {:since}",
                "", limit, 0, { gateway, since });
            if (recent.length >= limit) {
                throw new ApiError(429, "Gateway SMS quota exceeded.");
            }
        }
        const backlog = app.findRecordsByFilter("sms_jobs",
            "gateway = {:gateway} && (state = 'queued' || state = 'claimed')", "", 16, 0, { gateway });
        if (backlog.length >= 16) {
            throw new ApiError(429, "Gateway SMS queue is full.");
        }

        const job = new Record(app.findCollectionByNameOrId("sms_jobs"), {
            gateway, sender, request_key: key, message, destination_number: number, state: "queued",
        });
        app.save(job);
        result = sms.publicStatus(job);
        created = true;
    });

    if (created) {
        try {
            sms.wake(e.app, gateway);
        } catch (error) {
            e.app.logger().warn("SMS wake-up failed; pending queue will be reconciled.", "gateway", gateway);
        }
    }
    return e.json(created ? 201 : 200, result);
}, $apis.bodyLimit(2048), $apis.requireAuth("sms_senders"));

routerAdd("GET", "/pending", (e) => {
    const acceptsRecipient = e.request.url.query().get("destination") === "1";
    const filter = "gateway = {:gateway} && state = 'queued'" +
        (acceptsRecipient ? "" : " && destination_number = ''");
    const jobs = e.app.findRecordsByFilter("sms_jobs", filter,
        "created,id", 1, 0, { gateway: e.auth.id });
    return e.json(200, { id: jobs.length ? jobs[0].id : null });
}, $apis.requireAuth("sms_devices"));

routerAdd("POST", "/claim", (e) => {
    const sms = require(`${__hooks}/sms.js`);
    const { id, attempt, supports_destination } = e.requestInfo().body;
    sms.checkId(id);
    sms.checkAttempt(attempt);
    let result;
    e.app.runInTransaction((app) => {
        const job = sms.ownedJob(app, id, "gateway", e.auth.id);
        const number = job.getString("destination_number");
        if (number && supports_destination !== true) throw new ApiError(409, "Update the gateway to send to a job destination.");
        if (job.getString("state") === "queued") {
            job.set("state", "claimed");
            job.set("attempt", attempt);
            app.save(job);
        } else if (job.getString("state") !== "claimed" || job.getString("attempt") !== attempt) {
            throw new ApiError(409, "Job is no longer available to this attempt.");
        }
        result = { message: job.getString("message"), to: number || null };
    });
    return e.json(200, result);
}, $apis.bodyLimit(1024), $apis.requireAuth("sms_devices"));

routerAdd("POST", "/status", (e) => {
    const sms = require(`${__hooks}/sms.js`);
    const { id, attempt, state, reference } = e.requestInfo().body;
    sms.checkId(id);
    sms.checkAttempt(attempt);
    if (!["submitted", "failed", "unknown"].includes(state) ||
        (state === "submitted"
            ? !Number.isInteger(reference) || reference < 0 || reference > 255
            : reference != null)) {
        throw new BadRequestError("Invalid SMS status.");
    }
    const modemReference = reference == null ? "" : String(reference);
    e.app.runInTransaction((app) => {
        const job = sms.ownedJob(app, id, "gateway", e.auth.id);
        if (job.getString("attempt") !== attempt) {
            throw new ApiError(409, "Attempt does not match the claim.");
        }
        if (job.getString("state") === state && job.getString("modem_reference") === modemReference) {
            return;
        }
        if (job.getString("state") !== "claimed") {
            throw new ApiError(409, "Job already has a final status.");
        }
        job.set("state", state);
        job.set("modem_reference", modemReference);
        app.save(job);
    });
    return e.noContent(204);
}, $apis.bodyLimit(1024), $apis.requireAuth("sms_devices"));

routerAdd("GET", "/status", (e) => {
    const sms = require(`${__hooks}/sms.js`);
    const id = e.request.url.query().get("id");
    sms.checkId(id);
    return e.json(200, sms.publicStatus(sms.ownedJob(e.app, id, "sender", e.auth.id)));
}, $apis.requireAuth("sms_senders"));
