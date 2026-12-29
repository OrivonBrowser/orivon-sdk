// moving: Scene.qml, saying every two seconds how many frames were swapped and by which renderer.
#include <QElapsedTimer>
#include <QGuiApplication>
#include <QQmlApplicationEngine>
#include <QQuickWindow>
#include <QSGRendererInterface>
#include <QTimer>
#include <atomic>
#include <cstdio>

int main(int argc, char *argv[])
{
    QGuiApplication app(argc, argv);
    QQmlApplicationEngine engine;
    engine.loadFromModule("Moving", "Scene");
    auto *window = engine.rootObjects().isEmpty() ? nullptr : qobject_cast<QQuickWindow *>(engine.rootObjects().first());
    if (!window)
        return 1;
    std::atomic<int> frames { 0 };
    QObject::connect(window, &QQuickWindow::frameSwapped, window, [&] { ++frames; }, Qt::DirectConnection);
    QElapsedTimer clock;
    clock.start();
    QTimer every;
    QObject::connect(&every, &QTimer::timeout, &app, [&] {
        const int api = window->rendererInterface()->graphicsApi();
        std::printf("moving %.1f fps, %s\n", frames.exchange(0) * 1000.0 / clock.restart(), api == QSGRendererInterface::Software ? "software" : api == QSGRendererInterface::OpenGL ? "opengl" : "other");
        std::fflush(stdout);
    });
    every.start(2000);
    return app.exec();
}
