// What the Qt set must hold, in one program: QtQuick.VectorImage, a shader made by qt_add_shaders, particles whose source
// loads in another thread, the portal for a link, the page's dark setting, a program started by QProcess, and eight Quick windows. Prints "ok <what>".
#include <QDesktopServices>
#include <QGuiApplication>
#include <QImage>
#include <QProcess>
#include <QQmlContext>
#include <QQuickView>
#include <QStyleHints>
#include <QTimer>
#include <QUrl>
#include <cstdio>

static void say(bool ok, const char *what, const QString &seen = QString())
{
  std::printf("%s qt-%s %s\n", ok ? "ok" : "not ok", what, seen.toUtf8().constData());
  std::fflush(stdout);
}

static const char *schemeName()
{
  const auto s = QGuiApplication::styleHints()->colorScheme();
  return s == Qt::ColorScheme::Dark ? "dark" : s == Qt::ColorScheme::Light ? "light" : "unknown";
}

class Probe : public QObject {
  Q_OBJECT
public:
  QQuickView *first = nullptr;
  QList<QQuickView *> others;
  Q_INVOKABLE void open() { say(QDesktopServices::openUrl(QUrl("https://example.org/from-qt")), "openurl"); }
  Q_INVOKABLE void check()
  {
    const QImage picture = first->grabWindow();
    const auto at = [&](int x, int y) { return picture.pixelColor(x * picture.width() / 420, y * picture.height() / 300); };
    say(at(60, 60) == QColor("#008000"), "vectorimage", at(60, 60).name());
    say(at(150, 60) == QColor("#ff0000") && at(210, 60).red() < 140, "shadereffect", at(150, 60).name() + " " + at(210, 60).name());
    int blue = 0;
    for (int y = 20; y < 100; ++y)
      for (int x = 260; x < 340; ++x) blue += at(x, y).blue() > 150 && at(x, y).red() < 100;
    say(blue > 200, "particles", QString::number(blue));
    int drawn = 0;
    for (QQuickView *view : others) drawn += view->grabWindow().pixelColor(20, 20) == view->color();
    say(drawn == others.size(), "eight-windows", QString::number(drawn + 1));
    // The same program again, which prints and ends: a build without fork() starts it with posix_spawn().
    QProcess child;
    child.start(QCoreApplication::applicationFilePath(), {"child"});
    const bool ran = child.waitForFinished(20000) && child.exitCode() == 0 && child.readAllStandardOutput().startsWith("from-child");
    say(ran, "qprocess", ran ? QString() : child.errorString() + " " + QCoreApplication::applicationFilePath());
    std::printf("scheme %s\n", schemeName());
    std::puts("checked");
    std::fflush(stdout);
  }
};

int main(int argc, char **argv)
{
  if (argc > 1 && qstrcmp(argv[1], "child") == 0) return std::puts("from-child") < 0;
  QGuiApplication app(argc, argv);
  Probe probe;
  const char *colors[] = {"#804000", "#004080", "#400080", "#408000", "#800040", "#008040", "#404040"};
  for (int i = 0; i < 7; ++i) {
    auto *view = new QQuickView;
    view->setColor(QColor(colors[i]));
    view->setTitle(QString("window %1").arg(i + 2));
    view->resize(120, 90);
    view->show();
    probe.others.append(view);
  }
  probe.first = new QQuickView;
  probe.first->rootContext()->setContextProperty("probe", &probe);
  probe.first->setSource(QUrl("qrc:/scene.qml"));
  probe.first->show();
  std::printf("scheme %s\n", schemeName());
  QObject::connect(app.styleHints(), &QStyleHints::colorSchemeChanged, [] { std::printf("scheme %s\n", schemeName()); std::fflush(stdout); });
  QTimer::singleShot(2000, [] { std::puts("ready"); std::fflush(stdout); });
  return app.exec();
}
#include "main.moc"
