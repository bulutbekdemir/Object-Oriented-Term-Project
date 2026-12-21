function checkId(id) {
    if (typeof id !== "string" || id.length !== 15 || /[^a-z0-9]/.test(id)) {
        throw new BadRequestError("Invalid record ID.");
    }
}

function checkAttempt(attempt) {
    if (typeof attempt !== "string" || attempt.length !== 36 ||
        !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(attempt)) {
        throw new BadRequestError("Invalid attempt ID.");
    }
}

function ownedJob(app, id, ownerField, ownerId) {
    const job = app.findRecordById("sms_jobs", id);
    if (job.getString(ownerField) !== ownerId) {
        throw new NotFoundError();
    }
    return job;
}

function publicStatus(job) {
    return { id: job.id, state: job.getString("state") };
}

function wake(app, gateway) {
    const topic = `capr_sms_${gateway}`;
    const clients = app.subscriptionsBroker().clients();
    for (const id of Object.keys(clients)) {
        const client = clients[id];
        const auth = client.get("auth");
        if (auth?.id === gateway && auth.collection().name === "sms_devices" && client.hasSubscription(topic)) {
            client.send(new SubscriptionMessage({ name: topic, data: "{}" }));
        }
    }
}

module.exports = { checkId, checkAttempt, ownedJob, publicStatus, wake };
