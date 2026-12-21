migrate((app) => {
    const devices = app.findCollectionByNameOrId("devices");
    devices.fields.add(new TextField({ name: "name", max: 100 }));
    app.save(devices);
}, (app) => {
    const devices = app.findCollectionByNameOrId("devices");
    devices.fields.removeByName("name");
    app.save(devices);
});
