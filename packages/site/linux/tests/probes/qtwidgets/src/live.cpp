// A window that says what the person's pointer and keys did to it, driven by the steps of a run.
#include <QtWidgets>
#include <QDesktopServices>
#include <QtDBus>
#include "common.h"

struct Log : QObject {
  bool eventFilter(QObject *o, QEvent *e) override {
    const QByteArray who = o->objectName().toUtf8();
    if (who.isEmpty()) return false;
    switch (e->type()) {
    case QEvent::MouseButtonDblClick: say("live dbl " + who); break;
    case QEvent::Wheel: { auto *w = static_cast<QWheelEvent *>(e); say("live wheel " + who + " " + QByteArray::number(w->angleDelta().y()) + " " + QByteArray::number(w->pixelDelta().y())); break; }
    case QEvent::TabletPress: say("live tablet " + who); break;
    case QEvent::TouchBegin: say("live touch " + who); break;
    case QEvent::InputMethod: { auto *m = static_cast<QInputMethodEvent *>(e); say("live ime " + who + " commit=" + m->commitString().toUtf8() + " pre=" + m->preeditString().toUtf8()); break; }
    case QEvent::ToolTip: say("live tooltip " + who); break;
    case QEvent::Drop: say("live drop " + who); break;
    default: break;
    }
    return false;
  }
};
int main(int argc, char **argv) {
  QApplication app(argc, argv);
  app.setStyle("Fusion"); app.setFont(QFont("DejaVu Sans", 10));
  Log log; app.installEventFilter(&log);
  QMainWindow w; w.setObjectName("main"); w.resize(800, 600);
  auto *menu = w.menuBar()->addMenu("&File"); menu->addAction("Open&me", [] { say("live menu openme"); }); menu->addSeparator(); menu->addMenu("&Deeper")->addAction("&Leaf", [] { say("live menu leaf"); });
  auto *c = new QWidget; w.setCentralWidget(c);
  auto *line = new QLineEdit(c); line->setObjectName("line"); line->setGeometry(10, 10, 300, 30); line->setToolTip("a tip");
  QObject::connect(line, &QLineEdit::textChanged, [](const QString &t) { say("live text " + t.toUtf8()); });
  auto *combo = new QComboBox(c); combo->setGeometry(320, 10, 160, 30); combo->addItems({"one", "two", "three", "four"});
  QObject::connect(combo, &QComboBox::currentTextChanged, [](const QString &t) { say("live combo " + t.toUtf8()); });
  auto *spin = new QSpinBox(c); spin->setObjectName("spin"); spin->setGeometry(490, 10, 100, 30);
  QObject::connect(spin, &QSpinBox::valueChanged, [](int v) { say("live spin " + QByteArray::number(v)); });
  auto list = [&](const char *name, int x, const QStringList &items) { auto *l = new QListWidget(c); l->setObjectName(name); l->setGeometry(x, 60, 150, 200); l->addItems(items); l->setDragDropMode(QAbstractItemView::DragDrop); l->setDefaultDropAction(Qt::MoveAction); return l; };
  auto *a = list("listA", 10, {"apple", "banana", "cherry"}); auto *b = list("listB", 170, {"zebra"});
  auto dump = [a, b] { QByteArray s = "live lists"; for (auto *l : {a, b}) { s += " ["; for (int i = 0; i < l->count(); i++) s += l->item(i)->text().toUtf8() + ","; s += "]"; } say(s); };
  auto *edit = new QTextEdit(c); edit->setObjectName("edit"); edit->setGeometry(330, 60, 300, 200);
  auto *info = new QLabel(c); info->setObjectName("info"); info->setGeometry(10, 270, 600, 24);
  auto *right = new QPushButton("context", c); right->setGeometry(10, 300, 120, 32); right->setContextMenuPolicy(Qt::CustomContextMenu);
  QObject::connect(right, &QPushButton::customContextMenuRequested, [right](const QPoint &p) { auto *m = new QMenu(right); m->addAction("ctx item", [] { say("live ctx chosen"); }); m->popup(right->mapToGlobal(p)); say("live ctx open"); });
  auto *dlg = new QPushButton("dialog", c); dlg->setGeometry(140, 300, 120, 32);
  QObject::connect(dlg, &QPushButton::clicked, [&] { QMessageBox box(&w); box.setText("a modal question"); box.setStandardButtons(QMessageBox::Yes | QMessageBox::No); say("live dialog open"); say("live dialog answer " + QByteArray::number(box.exec())); });
  auto *dock = new QDockWidget("Dock"); dock->setObjectName("dock"); dock->setWidget(new QLabel("docked body")); w.addDockWidget(Qt::BottomDockWidgetArea, dock);
  QObject::connect(dock, &QDockWidget::topLevelChanged, [](bool f) { say("live dock floating " + QByteArray::number(f)); });
  for (const char *k : {"Ctrl+K", "Ctrl+Shift+P", "F5", "Alt+J", "Ctrl+T", "Ctrl+W", "Ctrl+N", "F11", "Ctrl+Q", "Ctrl+Tab", "Ctrl+P", "Ctrl+F"}) { auto *s = new QShortcut(QKeySequence(k), &w); QByteArray n(k); QObject::connect(s, &QShortcut::activated, [n] { say("live shortcut " + n); }); }
  auto report = [&] { const QByteArray s = QByteArray("live screen dpr=") + QByteArray::number(w.devicePixelRatioF()) + " size=" + QByteArray::number(w.width()) + "x" + QByteArray::number(w.height()) + " dpi=" + QByteArray::number(QGuiApplication::primaryScreen()->logicalDotsPerInch()); say(s); info->setText(s); };
  QTimer poll; QByteArray last; QObject::connect(&poll, &QTimer::timeout, [&] { const QByteArray now = QByteArray::number(w.devicePixelRatioF()) + "x" + QByteArray::number(w.width()) + "x" + QByteArray::number(w.height()); if (now != last) { last = now; report(); } const QPalette p = QApplication::palette(); static int dk = -1; const int d = p.color(QPalette::Window).lightness() < 128; if (d != dk) { dk = d; say("live palette dark=" + QByteArray::number(d) + " scheme=" + QByteArray::number(int(QGuiApplication::styleHints()->colorScheme()))); } });
  auto *clip = new QShortcut(QKeySequence("F6"), &w); QObject::connect(clip, &QShortcut::activated, [] { const QMimeData *m = QGuiApplication::clipboard()->mimeData(); say("live clip text=" + m->text().toUtf8() + " html=" + m->html().toUtf8() + " image=" + QByteArray::number(m->hasImage()) + " formats=" + m->formats().join(',').toUtf8()); });
  auto *put = new QShortcut(QKeySequence("F7"), &w); QObject::connect(put, &QShortcut::activated, [] { QImage i(16, 16, QImage::Format_RGB32); i.fill(Qt::blue); auto *m = new QMimeData; m->setImageData(i); m->setText("from qt"); m->setHtml("<i>from qt</i>"); QGuiApplication::clipboard()->setMimeData(m); say("live put"); });
  auto *d2 = new QShortcut(QKeySequence("F8"), &w); QObject::connect(d2, &QShortcut::activated, dump);
  auto *open = new QShortcut(QKeySequence("F9"), &w); QObject::connect(open, &QShortcut::activated, [&w] { say("live choosing"); say("live file " + QFileDialog::getOpenFileName(&w, "Open", "/tmp").toUtf8()); });
  QDir().mkpath("/tmp/pick"); QFile f("/tmp/pick/hello.txt"); f.open(QIODevice::WriteOnly); f.write("hi"); f.close();
  auto *ask = new QShortcut(QKeySequence("F10"), &w); QObject::connect(ask, &QShortcut::activated, [] { QDBusMessage m = QDBusMessage::createMethodCall("org.freedesktop.portal.Desktop", "/org/freedesktop/portal/desktop", "org.freedesktop.portal.Settings", "Read"); m << "org.freedesktop.appearance" << "color-scheme"; QDBusReply<QVariant> r = QDBusConnection::sessionBus().call(m); say("live portal valid=" + QByteArray::number(r.isValid()) + " " + r.error().message().toUtf8() + " v=" + QByteArray::number(qvariant_cast<QDBusVariant>(r.value()).variant().toUInt()) + " theme=" + qgetenv("QT_QPA_PLATFORMTHEME")); });
  auto *web = new QShortcut(QKeySequence("F4"), &w); QObject::connect(web, &QShortcut::activated, [] { say("live open " + QByteArray::number(QDesktopServices::openUrl(QUrl("https://example.org/from-qt")))); });
  w.show(); poll.start(200);
  QTimer::singleShot(500, [] { say("live ready"); });
  return app.exec();
}
