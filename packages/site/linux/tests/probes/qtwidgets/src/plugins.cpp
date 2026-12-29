// plugins <name>...: each plugin the set holds and no other probe uses, linked in and asked for. One line a check.
#include <QtWidgets>
#include <QtNetwork>
#include <QtOpenGLWidgets>
#include <QtPrintSupport>
#include <QtTest/QTest>
#include "common.h"

static void systray() {
  val("F.systray", QString("available=%1 messages=%2").arg(QSystemTrayIcon::isSystemTrayAvailable()).arg(QSystemTrayIcon::supportsMessages()));
  QSystemTrayIcon t; t.setIcon(QApplication::style()->standardIcon(QStyle::SP_ComputerIcon)); t.show(); QTest::qWait(200);
  val("F.systray", QString("shown-object visible=%1 geometry=%2").arg(t.isVisible()).arg(t.geometry().isValid()));
}
static void netinfo() {
  val("P.networkinformation/qnetworkmanager", QString("load=%1 backends=%2").arg(QNetworkInformation::loadBackendByName(u"networkmanager")).arg(QNetworkInformation::availableBackends().join(',')));
}
static void tls() {
  val("P.tls/qcertonlybackend", "backends=" + QSslSocket::availableBackends().join(','));
  val("P.tls/qcertonlybackend", QString("set=%1").arg(QSslSocket::setActiveBackend("cert-only")));
  const QList<QSslCertificate> c = QSslConfiguration::systemCaCertificates(); val("P.tls/qcertonlybackend", QString("cas>10=%1").arg(c.size() > 10));
}
static void inputcontext() {
  QInputMethod *im = QGuiApplication::inputMethod();
  val("P.platforminputcontexts", "module=" + qEnvironmentVariable("QT_IM_MODULE") + QString(" visible=%1 locale=%2").arg(im->isVisible()).arg(im->locale().name()));
}
static void platform() {
  QWidget w; w.setWindowTitle("plug"); w.resize(300, 200); auto *l = new QVBoxLayout(&w); l->addWidget(new QPushButton("A button")); l->addWidget(new QLabel("plugin window")); w.show(); QTest::qWait(400);
  val("P.platforms", QString("%1 exposed=%2 grab=%3x%4 screen=%5x%6").arg(QGuiApplication::platformName()).arg(w.windowHandle()->isExposed()).arg(w.grab().width()).arg(w.grab().height()).arg(QGuiApplication::primaryScreen()->size().width()).arg(QGuiApplication::primaryScreen()->size().height()));
}
// A dialog opened over a window is the active one, so its mnemonic answers (features.cpp's dialogs).
static void msgbox() {
  QWidget keep; keep.resize(200, 100); keep.show(); QTest::qWait(500);
  for (int i = 0; i < 3; i++) {
    QMessageBox box(QMessageBox::Question, "t", "q", QMessageBox::Yes | QMessageBox::No);
    QElapsedTimer t; t.start(); qint64 active = -1;
    QTimer poll; QObject::connect(&poll, &QTimer::timeout, [&] { if (active < 0 && box.isActiveWindow()) active = t.elapsed(); }); poll.start(10);
    QTimer::singleShot(2000, &box, [&] { say("note msgbox at2000 active=" + QByteArray::number(box.isActiveWindow()) + " focus=" + (QApplication::focusWidget() ? QApplication::focusWidget()->metaObject()->className() : "none")); QTest::keyClick(&box, Qt::Key_Y, Qt::AltModifier); });
    QTimer::singleShot(4000, &box, [&] { say("note msgbox still open"); box.done(-1); });
    const int r = box.exec();
    check("F.dialogs.messagebox-active", active >= 0 && r == QMessageBox::Yes, QString("round %1: active after %2 ms, exec=%3").arg(i).arg(active).arg(r));
  }
}
static void wait_() { QTest::qWait(3000); }

int main(int argc, char **argv) {
  QApplication app(argc, argv);
  app.setStyle("Fusion"); app.setFont(QFont("DejaVu Sans", 9));
  QStringList a = app.arguments().mid(1);
  const std::pair<const char *, void (*)()> all[] = {{"systray", systray}, {"netinfo", netinfo}, {"tls", tls}, {"im", inputcontext}, {"platform", platform}, {"msgbox", msgbox}, {"wait", wait_}};
  for (auto &[name, fn] : all)
    if (a.contains(name)) { say(QByteArray("part ") + name); fn(); }
  say("probe-done");
  return 0;
}
