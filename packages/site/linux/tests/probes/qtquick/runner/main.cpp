// qmlrun [--size WxH] <file.qml> [args...]: loads a QML file from disk with every module of the set linked in. A root that
// is no window is shown in one. QML reaches `probe` for reports, pixels and the environment.
#include <QApplication>
#include <QImage>
#include <QJsonDocument>
#include <QQmlApplicationEngine>
#include <QQmlContext>
#include <QQuickItem>
#include <QQuickView>
#include <QQuickWindow>
#include <QSGRendererInterface>
#include <QQuickStyle>
#include <QTimer>
#include <cstdio>

class Probe : public QObject {
    Q_OBJECT
public:
    using QObject::QObject;
    Q_INVOKABLE void say(const QString &line) { std::printf("%s\n", line.toUtf8().constData()); std::fflush(stdout); }
    Q_INVOKABLE void check(const QString &id, bool ok, const QString &seen = QString()) {
        say(ok ? "ok " + id : "not ok " + id + " " + seen);
    }
    Q_INVOKABLE QString env(const QString &name) { return qEnvironmentVariable(name.toUtf8().constData()); }
    // The colour at x,y of what the window has drawn, as #rrggbb.
    Q_INVOKABLE QString pixel(QQuickWindow *window, int x, int y) {
        const QImage image = window->grabWindow();
        if (!image.valid(x, y)) return "none " + QString::number(image.width()) + "x" + QString::number(image.height());
        return image.pixelColor(x, y).name();
    }
    // Colours of several points of one grab: points is a list [x0,y0,x1,y1,...].
    Q_INVOKABLE QStringList pixels(QQuickWindow *window, const QVariantList &points) {
        const QImage image = window->grabWindow();
        QStringList out;
        for (int i = 0; i + 1 < points.size(); i += 2)
            out << (image.valid(points[i].toInt(), points[i + 1].toInt()) ? image.pixelColor(points[i].toInt(), points[i + 1].toInt()).name() : "none");
        return out;
    }
    // How many pixels of a rectangle are not the window's white.
    Q_INVOKABLE int inked(QQuickWindow *window, int x, int y, int w, int h) {
        const QImage image = window->grabWindow();
        int n = 0;
        for (int j = y; j < y + h; ++j)
            for (int i = x; i < x + w; ++i)
                if (image.valid(i, j) && image.pixelColor(i, j) != Qt::white) ++n;
        return n;
    }
    Q_INVOKABLE bool save(QQuickWindow *window, const QString &file) { return window->grabWindow().save(file); }
    Q_INVOKABLE int graphicsApi(QQuickWindow *window) { return window->rendererInterface()->graphicsApi(); }
};

int main(int argc, char *argv[])
{
    QApplication app(argc, argv);
    app.setOrganizationName("probe");
    app.setApplicationName("qmlrun");
    QStringList args = app.arguments().mid(1);
    QSize size(800, 600);
    if (args.size() > 1 && args[0] == "--size") {
        const QStringList wh = args[1].split('x');
        size = QSize(wh[0].toInt(), wh.value(1).toInt());
        args = args.mid(2);
    }
    if (args.isEmpty()) { std::fprintf(stderr, "qmlrun: no file\n"); return 2; }
    qmlRegisterSingletonInstance("Probe", 1, 0, "Probe", new Probe(&app));
    QQmlApplicationEngine engine;
    engine.rootContext()->setContextProperty("args", args.mid(1));
    QObject::connect(&engine, &QQmlEngine::quit, &app, &QCoreApplication::quit, Qt::QueuedConnection);
    QObject::connect(&engine, &QQmlEngine::exit, &app, &QCoreApplication::exit, Qt::QueuedConnection);
    QObject::connect(&engine, &QQmlEngine::warnings, [](const QList<QQmlError> &) {});
    QQmlComponent component(&engine, QUrl::fromLocalFile(args[0]));
    QObject *root = component.create();
    if (!root) {
        std::printf("qmlrun: %s\n", component.errorString().toUtf8().constData());
        return 1;
    }
    if (!qobject_cast<QQuickWindow *>(root)) {
        if (auto *item = qobject_cast<QQuickItem *>(root)) {
            auto *view = new QQuickView(&engine, nullptr);
            view->setResizeMode(QQuickView::SizeRootObjectToView);
            view->resize(item->width() > 0 ? QSize(item->width(), item->height()) : size);
            view->setContent(QUrl::fromLocalFile(args[0]), &component, item);
            view->show();
        }
    }
    const int code = app.exec();
    std::printf("qmlrun: exit %d\n", code);
    return code;
}
#include "main.moc"
