routerAdd("GET", "/api/capr/worker/alarms/{room}", (e) => {
    const capr = require(`${__hooks}/capr.js`);
    const room = e.request.pathValue("room");
    return e.json(200, capr.find(e.app, "alarms", "classroom = {:room} && disabled = false", "", { room }).map((alarm) => ({
        id: alarm.id, metric: alarm.getString("metric"), threshold: alarm.getFloat("threshold"),
        latched: alarm.getBool("latched"), revision: alarm.getInt("revision"),
        created: alarm.getString("created"), lastObservedAt: alarm.getString("last_observed_at"),
    })));
}, $apis.requireAuth("telemetry_workers"));

routerAdd("POST", "/api/capr/worker/readings", (e) => {
    const capr = require(`${__hooks}/capr.js`);
    const body = e.requestInfo().body;
    const messageId = capr.text(body.message_id, 128);
    const observed = Date.parse(body.observed_at);
    if (!Number.isFinite(observed) || !body.payload || !Array.isArray(body.alarms)) {
        throw new BadRequestError("Invalid reading.");
    }

    let duplicate = false;
    e.app.runInTransaction((app) => {
        const device = app.findRecordById("devices", body.device);
        if (device.getString("classroom") !== body.classroom) {
            throw new BadRequestError("Device is no longer assigned to this classroom.");
        }
        const previous = app.findRecordsByFilter("readings", "device = {:device} && message_id = {:mid}",
            "", 1, 0, { device: device.id, mid: messageId });
        if (previous.length) {
            duplicate = true;
            return;
        }
        const alarms = capr.find(app, "alarms", "classroom = {:room} && disabled = false", "", { room: body.classroom });
        const updates = new Map(body.alarms.map((update) => [update.id, update]));
        if (updates.size !== alarms.length || alarms.some((alarm) =>
            updates.get(alarm.id)?.revision !== alarm.getInt("revision"))) {
            throw new ApiError(409, "The alarm state changed; refresh before retrying.");
        }

        capr.put(app, "readings", { device: device.id, classroom: body.classroom,
            message_id: messageId, observed_at: capr.timestamp(observed), payload: body.payload });

        for (const alarm of alarms) {
            const update = updates.get(alarm.id);
            const value = body.payload[alarm.getString("metric")];
            const created = Date.parse(alarm.getString("created").replace(" ", "T"));
            const last = Date.parse(alarm.getString("last_observed_at").replace(" ", "T"));
            if (!Number.isFinite(value) || observed <= created || (Number.isFinite(last) && observed <= last)) {
                continue;
            }
            if (typeof update.latched !== "boolean") throw new BadRequestError("Invalid alarm state.");
            const triggered = update.latched && !alarm.getBool("latched");
            alarm.set("latched", update.latched);
            alarm.set("revision", alarm.getInt("revision") + 1);
            alarm.set("last_observed_at", capr.timestamp(observed));
            app.save(alarm);
            if (!triggered) continue;

            const owner = app.findRecordById("users", alarm.getString("owner"));
            const metric = alarm.getString("metric") === "T" ? "Temperature" : "CO2";
            const units = metric === "CO2" ? "ppm" : "C";
            const message = `CAPR alert: ${metric} ${value} ${units}. Limit ${alarm.getFloat("threshold")} ${units}.`;
            const channel = alarm.getString("channel");
            if (channel !== "sms") {
                capr.put(app, "alarm_notifications", { alarm: alarm.id, channel: "email",
                    destination: owner.email(), message, state: "queued" });
            }
            const gateway = owner.getString("sms_gateway");
            if (channel !== "email" && gateway) {
                capr.put(app, "alarm_notifications", { alarm: alarm.id, channel: "sms",
                    destination: gateway, sms_number: owner.getString("sms_number"), message, state: "queued" });
            }
        }
    });
    return e.json(duplicate ? 200 : 201, { duplicate });
}, $apis.bodyLimit(65536), $apis.requireAuth("telemetry_workers"));

routerAdd("POST", "/api/capr/worker/notifications/claim", (e) => {
    const channel = e.requestInfo().body.channel;
    if (!["email", "sms"].includes(channel)) throw new BadRequestError();
    let claimed = null;
    e.app.runInTransaction((app) => {
        const now = new Date().toISOString().replace("T", " ");
        const expired = new Date(Date.now() - 300000).toISOString().replace("T", " ");
        const abandoned = app.findRecordsByFilter("alarm_notifications",
            "state = 'sending' && claimed_at < {:expired}", "", 25, 0, { expired });
        for (const job of abandoned) {
            job.set("state", "unknown");
            app.save(job);
        }

        const job = app.findRecordsByFilter("alarm_notifications",
            "state = 'queued' && channel = {:channel}", "created,id", 1, 0, { channel })[0];
        if (!job) return;
        job.set("state", "sending");
        job.set("claimed_at", now);
        app.save(job);
        claimed = { id: job.id, destination: job.getString("destination"), message: job.getString("message"),
            number: job.getString("sms_number") || null };
    });
    return e.json(200, { job: claimed });
}, $apis.bodyLimit(1024), $apis.requireAuth("telemetry_workers"));

routerAdd("POST", "/api/capr/worker/notifications/{id}/finish", (e) => {
    const state = e.requestInfo().body.state;
    if (!["sent", "failed", "unknown"].includes(state)) throw new BadRequestError();
    e.app.runInTransaction((app) => {
        const job = app.findRecordById("alarm_notifications", e.request.pathValue("id"));
        if (job.getString("state") !== "sending") throw new ApiError(409, "Notification is not claimed.");
        job.set("state", state);
        app.save(job);
    });
    return e.noContent(204);
}, $apis.bodyLimit(1024), $apis.requireAuth("telemetry_workers"));
