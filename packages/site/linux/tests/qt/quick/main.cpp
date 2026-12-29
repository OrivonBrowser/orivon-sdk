// quickshot [picture.ppm]: Scene.qml, grabbed after its first frame.
#include <QGuiApplication>
#include <QQmlApplicationEngine>
#include <QQuickWindow>
#include <QTimer>
#include <cstdio>

int main(int argc, char *argv[])
{
    QGuiApplication app(argc, argv);
    QQmlApplicationEngine engine;
    engine.loadFromModule("Shot", "Scene");
    auto *window = engine.rootObjects().isEmpty() ? nullptr : qobject_cast<QQuickWindow *>(engine.rootObjects().first());
    if (!window)
        return 1;
    if (app.arguments().size() < 2)
        return app.exec();
    QTimer::singleShot(300, &app, [&] {
        const bool saved = window->grabWindow().save(app.arguments().at(1), "PPM");
        std::printf("quick %s\n", saved ? "saved" : "NOT SAVED");
        app.exit(saved ? 0 : 1);
    });
    return app.exec();
}
