// The behaviours a developer relies on beyond single widgets: features [name]... [--cert <file>]
#include <QtWidgets>
#include <QtTest/QTest>
#include <QtSvg/QSvgRenderer>
#include <QtSql>
#include <QtNetwork>
#include <QtConcurrent>
#include <QPrinter>
#include <QPrinterInfo>
#include <QPrintDialog>
#include <QPageSetupDialog>
#include <QPrintPreviewDialog>
#include <QtDBus>
#include <QDesktopServices>
#include <dlfcn.h>
#include "common.h"
#include "data.h"

static QString cert;

static void completer() {
  QWidget w; QLineEdit e(&w); auto *c = new QCompleter(QStringList{"alpha", "alpine", "beta"}, &e); e.setCompleter(c); w.resize(300, 200); w.show(); QTest::qWaitForWindowExposed(&w); e.setFocus();
  QTest::keyClicks(&e, "al"); QTest::qWait(200); val("F.completer", QString("popup=%1 n=%2").arg(c->popup()->isVisible()).arg(c->completionModel()->rowCount()));
  QTest::keyClick(c->popup(), Qt::Key_Down); QTest::keyClick(c->popup(), Qt::Key_Return); val("F.completer", "text=" + e.text());
}
static void bigview() {
  QStandardItemModel m; QElapsedTimer t; t.start();
  for (int i = 0; i < 100000; i++) m.appendRow(new QStandardItem(QString("row %1").arg(i)));
  QTreeView v; v.setUniformRowHeights(true); v.setModel(&m); v.resize(300, 300); v.show(); QTest::qWaitForWindowExposed(&v);
  v.scrollToBottom(); QTest::qWait(100); const int bottom = v.indexAt(QPoint(10, v.viewport()->height() - 3)).row();
  QSortFilterProxyModel p; p.setSourceModel(&m); p.setFilterFixedString("999"); p.sort(0, Qt::DescendingOrder);
  val("F.bigview", QString("bottom=%1 filtered=%2 first=%3").arg(bottom).arg(p.rowCount()).arg(p.index(0, 0).data().toString()));
  say("note bigview ms=" + QByteArray::number(t.elapsed()));
  QTableView tv; tv.setModel(&m); tv.resize(300, 300); tv.show(); tv.selectAll(); val("F.bigview", QString("selected=%1").arg(tv.selectionModel()->selectedRows().size()));
}
static void richtext() {
  QTextDocument d; d.setDefaultFont(QFont("DejaVu Sans", 10)); d.setTextWidth(300);
  d.setHtml("<h1>Title</h1><p style='text-align:justify'>Justified text that wraps over several lines so that the layout has to work, with <sup>sup</sup> and <sub>sub</sub> and a long word: antidisestablishmentarianism.</p><table width='100%' cellpadding=4 border=1><tr><th>a</th><th>b</th></tr><tr><td colspan=2>wide</td></tr></table><ol><li>one</li><li>two<ul><li>deep</li></ul></li></ol><pre>  pre  formatted</pre>");
  val("F.richtext", QString("h=%1 w=%2 blocks=%3 frames=%4").arg(qRound(d.size().height())).arg(qRound(d.idealWidth())).arg(d.blockCount()).arg(d.rootFrame()->childFrames().size()));
  val("F.richtext", "md=" + QString::number(d.toMarkdown().size()) + " html=" + QString::number(d.toHtml().size()));
  QTextDocument md; md.setMarkdown("# H\n\n- [x] done\n\n| a | b |\n|---|---|\n| 1 | 2 |\n"); val("F.richtext", QString("mdblocks=%1").arg(md.blockCount()));
}
static void printpdf() {
  QPrinter pr(QPrinter::HighResolution); pr.setOutputFormat(QPrinter::PdfFormat); pr.setOutputFileName("/tmp/out.pdf"); pr.setPageSize(QPageSize::A4);
  { QPainter p(&pr); p.setFont(QFont("DejaVu Sans", 20)); p.drawText(200, 400, "printed from Qt"); p.fillRect(200, 600, 900, 400, Qt::red); pr.newPage(); p.drawText(200, 400, "page two"); }
  QFile f("/tmp/out.pdf"); f.open(QIODevice::ReadOnly); const QByteArray all = f.readAll();
  val("F.printpdf", QString("head=%1 pages=%2 eof=%3 big=%4").arg(QString(all.left(5))).arg(all.count("/Type /Page\n")).arg(all.trimmed().endsWith("%%EOF")).arg(all.size() > 3000));
  val("F.printpdf", QString("res=%1 width=%2 printers=%3").arg(pr.resolution()).arg(pr.width()).arg(QPrinterInfo::availablePrinterNames().size()));
  QTextDocument d; d.setHtml("<p>a</p>"); d.print(&pr); val("F.printpdf", QString("doc=%1").arg(QFileInfo("/tmp/out.pdf").size() > 500));
}
static void svgrender() {
  QSvgRenderer r(QByteArray("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'><g id='a' transform='rotate(10 20 20)'><rect x='5' y='5' width='30' height='30' rx='6' fill='#e00' stroke='black' stroke-width='2'/></g><circle id='c' cx='30' cy='30' r='8' fill='blue' fill-opacity='.5'/></svg>"));
  QImage i(80, 80, QImage::Format_ARGB32_Premultiplied); i.fill(Qt::white); QPainter p(&i); r.render(&p); p.end();
  val("F.svgrender", QString("valid=%1 box=%2 px=%3,%4,%5").arg(r.isValid()).arg(r.viewBox().width()).arg(i.pixelColor(20, 20).name(), i.pixelColor(60, 60).name(), i.pixelColor(2, 2).name()));
  val("F.svgrender", QString("exists=%1 anim=%2").arg(r.elementExists("c")).arg(r.animated()));
}
static void movie() {
  QByteArray gif = QByteArray::fromBase64(GIF); QBuffer b(&gif); b.open(QIODevice::ReadOnly); QMovie m(&b); QStringList got; QObject::connect(&m, &QMovie::frameChanged, [&](int n) { if (got.size() < 5) got << QString("%1:%2").arg(n).arg(m.currentImage().pixelColor(2, 2).name()); });
  QElapsedTimer t; t.start(); m.start(); QTest::qWait(600); m.stop();
  val("F.movie", got.join(' ') + QString(" count=%1 valid=%2").arg(m.frameCount()).arg(m.isValid()));
}
static void concurrent() {
  QList<int> in; for (int i = 0; i < 10000; i++) in << i;
  auto mapped = QtConcurrent::blockingMappedReduced<long long>(in, [](int v) { return (long long)v * v; }, [](long long &a, long long v) { a += v; });
  QSet<Qt::HANDLE> ids; QMutex mx; QtConcurrent::blockingMap(in, [&](int) { QMutexLocker l(&mx); ids.insert(QThread::currentThreadId()); });
  auto fut = QtConcurrent::run([] { QThread::msleep(100); return 42; }); QFutureWatcher<int> w; QEventLoop loop; QObject::connect(&w, &QFutureWatcher<int>::finished, &loop, &QEventLoop::quit); w.setFuture(fut); QTimer::singleShot(5000, &loop, &QEventLoop::quit); loop.exec();
  val("F.concurrent", QString("sum=%1 threads>1=%2 ideal>1=%3 future=%4").arg(mapped).arg(ids.size() > 1).arg(QThread::idealThreadCount() > 1).arg(fut.result()));
}
static void thread() {
  QThread th; QObject worker; worker.moveToThread(&th); th.start(); Qt::HANDLE there = nullptr; QEventLoop loop; QString back;
  QMetaObject::invokeMethod(&worker, [&] { there = QThread::currentThreadId(); QMetaObject::invokeMethod(qApp, [&] { back = QThread::currentThread() == qApp->thread() ? "main" : "other"; loop.quit(); }); });
  QTimer::singleShot(5000, &loop, &QEventLoop::quit); loop.exec(); th.quit(); const bool done = th.wait(3000);
  val("F.thread", QString("other=%1 back=%2 joined=%3").arg(there != QThread::currentThreadId()).arg(back).arg(done));
  QMutex m; QWaitCondition c; QSemaphore s; int n = 0; std::unique_ptr<QThread> ts[8];
  for (auto &t : ts) { t.reset(QThread::create([&] { for (int i = 0; i < 1000; i++) { QMutexLocker l(&m); n++; } s.release(); })); t->start(); }
  const bool all = s.tryAcquire(8, 5000); for (auto &t : ts) t->wait(3000); val("F.thread", QString("all=%1 n=%2").arg(all).arg(n));
}
static void timers() {
  QElapsedTimer t; int n = 0; QList<qint64> at; QTimer tm; tm.setTimerType(Qt::PreciseTimer); tm.setInterval(10); QEventLoop loop;
  QObject::connect(&tm, &QTimer::timeout, [&] { at << t.nsecsElapsed(); if (++n == 100) loop.quit(); });
  t.start(); tm.start(); QTimer::singleShot(10000, &loop, &QEventLoop::quit); loop.exec(); tm.stop();
  qint64 worst = 0; for (int i = 1; i < at.size(); i++) worst = qMax(worst, at[i] - at[i - 1]);
  const double total = at.isEmpty() ? 0 : at.last() / 1e6;
  say("note timers total_ms=" + QByteArray::number(total) + " worst_ms=" + QByteArray::number(worst / 1e6));
  check("F.timers", n == 100 && total > 990 && total < 1100, QString("100x10ms took %1 ms, worst gap %2 ms").arg(total).arg(worst / 1e6));
  t.start(); QEventLoop l2; QTimer::singleShot(1, Qt::PreciseTimer, &l2, &QEventLoop::quit); l2.exec(); check("F.timers", t.nsecsElapsed() < 20000000, QString("1ms shot took %1 ms").arg(t.nsecsElapsed() / 1e6));
  val("F.timers", QString("zero=%1").arg([] { int c = 0; QEventLoop l; QTimer::singleShot(0, [&] { c++; l.quit(); }); l.exec(); return c; }()));
}
static void sqlite() {
  QSqlDatabase db = QSqlDatabase::addDatabase("QSQLITE"); db.setDatabaseName("/tmp/p.db"); const bool open = db.open();
  QSqlQuery q(db); q.exec("drop table if exists t"); q.exec("create table t(id integer primary key, name text, v real)");
  db.transaction(); q.prepare("insert into t(name, v) values(?, ?)"); for (int i = 0; i < 1000; i++) { q.addBindValue(QString("n%1 é").arg(i)); q.addBindValue(i / 7.0); q.exec(); } db.commit();
  q.exec("select count(*), sum(v) from t"); q.next(); val("F.sqlite", QString("open=%1 n=%2 sum=%3").arg(open).arg(q.value(0).toInt()).arg(q.value(1).toDouble(), 0, 'f', 2));
  QSqlTableModel m(nullptr, db); m.setTable("t"); m.setFilter("id <= 3"); m.select(); m.setData(m.index(0, 1), "edited"); const bool sub = m.submitAll(); m.select(); val("F.sqlite", QString("rows=%1 sub=%2 first=%3").arg(m.rowCount()).arg(sub).arg(m.index(0, 1).data().toString()));
  q.exec("create virtual table f using fts5(x)"); val("F.sqlite", QString("fts5=%1 err=%2").arg(q.lastError().type()).arg(q.lastError().databaseText()));
  q.exec("select sqlite_version()"); q.next(); say("note sqlite " + q.value(0).toString().toUtf8());
  val("F.sqlite", "drivers=" + QSqlDatabase::drivers().join(','));
  db.close(); QFile::remove("/tmp/p.db");
}
static void settings() {
  QCoreApplication::setOrganizationName("orv"); QSettings s; const int before = s.value("visits", 0).toInt(); s.setValue("visits", before + 1); s.setValue("list", QStringList{"a", "b c"}); s.setValue("group/point", QPoint(3, 4)); s.sync();
  val("F.settings", QString("status=%1 path=%2 writable=%3").arg(s.status()).arg(QFileInfo(s.fileName()).fileName()).arg(s.isWritable()));
  QSettings again; val("F.settings", QString("list=%1 point=%2").arg(again.value("list").toStringList().join('|')).arg(again.value("group/point").toPoint().y()));
  say("note settings visits=" + QByteArray::number(before + 1) + " file=" + s.fileName().toUtf8());
}
static void process() {
  QProcess p; p.start("/bin/sh", {"-c", "echo hi"}); const bool st = p.waitForStarted(5000); p.waitForFinished(5000);
  val("F.process", QString("sh started=%1 code=%2 out=%3 err=%4").arg(st).arg(p.exitCode()).arg(QString(p.readAllStandardOutput().trimmed())).arg(int(p.error())));
  QProcess me; me.start(QCoreApplication::applicationFilePath(), {"child"}); const bool s2 = me.waitForStarted(20000); me.write("to child\n"); me.closeWriteChannel(); const bool f2 = me.waitForFinished(30000);
  val("F.process", QString("self started=%1 finished=%2 code=%3 out=%4").arg(s2).arg(f2).arg(me.exitCode()).arg(QString(me.readAllStandardOutput().trimmed())));
  say("note process app=" + QCoreApplication::applicationFilePath().toUtf8() + " err=" + me.errorString().toUtf8());
  QProcess none; none.start("/nowhere/at/all"); const bool s3 = none.waitForStarted(3000); val("F.process", QString("missing started=%1 error=%2").arg(s3).arg(int(none.error())));
  QProcess mod; mod.setChildProcessModifier([] {}); mod.start("/bin/true"); val("D.spawn", QString("modifier started=%1 %2").arg(mod.waitForStarted(3000)).arg(mod.errorString()));
}
static void dbus() {
  QDBusConnection bus = QDBusConnection::sessionBus(); val("F.dbus", QString("connected=%1").arg(bus.isConnected()));
  QDBusInterface i("org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus", bus); QDBusReply<QStringList> r = i.call("ListNames"); val("F.dbus", QString("names=%1 has=%2").arg(r.isValid()).arg(r.value().contains(bus.baseService())));
  const bool reg = bus.registerService("org.orivon.probe"); QObject o; o.setObjectName("probe"); val("F.dbus", QString("registered=%1 object=%2").arg(reg).arg(bus.registerObject("/probe", &o, QDBusConnection::ExportAllContents)));
  QDBusMessage m = QDBusMessage::createMethodCall("org.orivon.probe", "/probe", "org.freedesktop.DBus.Properties", "Get"); m << "" << "objectName"; QDBusMessage back = bus.call(m, QDBus::BlockWithGui, 5000); val("F.dbus", QString("self=%1 %2").arg(back.type()).arg(back.arguments().value(0).value<QDBusVariant>().variant().toString()));
  QDBusReply<bool> gone = bus.interface()->isServiceRegistered("org.nobody.here"); val("F.dbus", QString("nobody=%1").arg(gone.value()));
}
static void openurl() {
  val("F.openurl", QString("https=%1").arg(QDesktopServices::openUrl(QUrl("https://example.org/probe"))));
}
static void dialogs() {
  auto run = [](const char *id, auto make, auto act) { auto d = make(); // A key needs the dialog active, which takes a round trip to the compositor; a dialog the key leaves open is ended.
    QTimer::singleShot(400, [&] { (void)QTest::qWaitForWindowActive(&*d, 10000); act(&*d); QTimer::singleShot(5000, &*d, [&] { d->done(-1); }); }); const int r = d->exec(); val(id, QString("%1 exec=%2").arg(d->metaObject()->className()).arg(r)); };
  run("F.dialogs", [] { return std::make_unique<QDialog>(); }, [](QDialog *d) { d->done(7); });
  run("F.dialogs", [] { return std::make_unique<QMessageBox>(QMessageBox::Question, "t", "q", QMessageBox::Yes | QMessageBox::No); }, [](QMessageBox *d) { QTest::keyClick(d, Qt::Key_Y, Qt::AltModifier); });
  run("F.dialogs", [] { return std::make_unique<QInputDialog>(); }, [](QInputDialog *d) { d->setTextValue("typed"); d->accept(); });
  run("F.dialogs", [] { return std::make_unique<QColorDialog>(Qt::green); }, [](QColorDialog *d) { QTest::keyClick(d, Qt::Key_Escape); });
  run("F.dialogs", [] { return std::make_unique<QFontDialog>(); }, [](QFontDialog *d) { d->accept(); });
  run("F.dialogs", [] { auto d = std::make_unique<QFileDialog>(); d->setOption(QFileDialog::DontUseNativeDialog); d->setDirectory("/tmp"); return d; }, [](QFileDialog *d) { d->reject(); });
  run("F.dialogs", [] { return std::make_unique<QProgressDialog>("p", "c", 0, 10); }, [](QProgressDialog *d) { d->cancel(); });
  run("F.dialogs", [] { auto d = std::make_unique<QWizard>(); d->addPage(new QWizardPage); return d; }, [](QWizard *d) { d->accept(); });
  run("F.dialogs", [] { auto d = std::make_unique<QPageSetupDialog>(); return d; }, [](QPageSetupDialog *d) { d->reject(); });
  QPrinter pr; pr.setOutputFormat(QPrinter::PdfFormat); run("F.dialogs", [&] { return std::make_unique<QPrintDialog>(&pr); }, [](QPrintDialog *d) { d->reject(); });
  run("F.dialogs", [&] { return std::make_unique<QPrintPreviewDialog>(&pr); }, [](QPrintPreviewDialog *d) { d->reject(); });
  run("F.dialogs", [] { return std::make_unique<QErrorMessage>(); }, [](QErrorMessage *d) { d->showMessage("x"); d->accept(); });
  { QDialog d; d.setModal(true); d.show(); QTest::qWait(100); val("F.dialogs", QString("modal=%1").arg(QApplication::activeModalWidget() == &d)); d.close(); }
  QTimer::singleShot(400, [] { if (auto *w = QApplication::activeModalWidget()) static_cast<QDialog *>(w)->reject(); });
  val("F.dialogs", "open=" + QFileDialog::getOpenFileName(nullptr, "o", "/tmp", {}, nullptr, QFileDialog::DontUseNativeDialog));
}
static void docks() {
  QMainWindow m; auto *d = new QDockWidget("d"); d->setObjectName("d"); d->setWidget(new QTextEdit); m.addDockWidget(Qt::LeftDockWidgetArea, d); auto *e = new QDockWidget("e"); e->setObjectName("e"); e->setWidget(new QTextEdit); m.addDockWidget(Qt::LeftDockWidgetArea, e); m.tabifyDockWidget(d, e); m.setCentralWidget(new QLabel("c")); m.resize(400, 300); m.show(); QTest::qWaitForWindowExposed(&m);
  val("F.docks", QString("tabbed=%1").arg(m.tabifiedDockWidgets(d).size()));
  d->setFloating(true); d->resize(150, 120); QTest::qWait(300); val("F.docks", QString("floating=%1 window=%2 visible=%3 exposed=%4").arg(d->isFloating()).arg(d->isWindow()).arg(d->isVisible()).arg(d->windowHandle() && d->windowHandle()->isExposed()));
  const QByteArray state = m.saveState(); d->setFloating(false); QTest::qWait(100); const bool back = !d->isFloating(); m.restoreState(state); QTest::qWait(100); val("F.docks", QString("back=%1 restored=%2").arg(back).arg(d->isFloating()));
  m.addDockWidget(Qt::BottomDockWidgetArea, d); d->setFloating(false); val("F.docks", QString("area=%1").arg(m.dockWidgetArea(d))); d->close(); val("F.docks", QString("closed=%1").arg(d->isVisible()));
}
static void mdi() {
  QMdiArea a; for (int i = 0; i < 6; i++) a.addSubWindow(new QTextEdit)->setWindowTitle(QString::number(i)); a.resize(600, 400); a.show(); QTest::qWaitForWindowExposed(&a); for (auto *s : a.subWindowList()) s->show();
  a.tileSubWindows(); QString t; for (auto *s : a.subWindowList()) t += QString("%1,%2,%3x%4;").arg(s->x()).arg(s->y()).arg(s->width()).arg(s->height()); val("F.mdi", "tile " + t);
  a.cascadeSubWindows(); t.clear(); for (auto *s : a.subWindowList()) t += QString("%1,%2;").arg(s->x()).arg(s->y()); val("F.mdi", "cascade " + t);
  a.setViewMode(QMdiArea::TabbedView); val("F.mdi", QString("tabs=%1").arg(a.findChildren<QTabBar *>().size())); a.setViewMode(QMdiArea::SubWindowView); a.closeAllSubWindows(); val("F.mdi", QString("left=%1").arg(a.subWindowList().size()));
}
static void styles() {
  for (const char *name : {"Fusion", "Windows"}) { QApplication::setStyle(name); QWidget w; auto *l = new QVBoxLayout(&w); l->addWidget(new QPushButton("b")); l->addWidget(new QCheckBox("c")); l->addWidget(new QComboBox); l->addWidget(new QSlider(Qt::Horizontal)); w.resize(200, 150); w.show(); QTest::qWaitForWindowExposed(&w);
    val("F.styles", QString("%1 name=%2 px=%3 hint=%4x%5").arg(name, QApplication::style()->name(), w.grab().toImage().pixelColor(3, 3).name()).arg(w.sizeHint().width()).arg(w.sizeHint().height())); }
  qApp->setStyleSheet("QPushButton { background: #123456; color: white; border: 2px solid red; }"); QPushButton b("s"); b.resize(60, 30); val("F.styles", "sheet=" + b.grab().toImage().pixelColor(5, 5).name()); qApp->setStyleSheet({});
}
static void dark() {
  const QPalette p = QApplication::palette(); say("note dark scheme=" + QByteArray::number(int(QGuiApplication::styleHints()->colorScheme())) + " window=" + p.color(QPalette::Window).name().toUtf8() + " text=" + p.color(QPalette::WindowText).name().toUtf8());
  val("F.dark", QString("scheme=%1 darkbg=%2").arg(int(QGuiApplication::styleHints()->colorScheme())).arg(p.color(QPalette::Window).lightness() < 128));
}
static void rtl() {
  QApplication::setLayoutDirection(Qt::RightToLeft); QWidget w; auto *l = new QHBoxLayout(&w); auto *a = new QPushButton("a"); auto *b = new QLabel("שלום עולם"); l->addWidget(a); l->addWidget(b); w.resize(300, 60); w.show(); QTest::qWaitForWindowExposed(&w);
  QLineEdit e; e.setText("abc שלום 123"); val("F.rtl", QString("a.x=%1 b.x=%2 dir=%3").arg(a->x()).arg(b->x()).arg(int(e.text().isRightToLeft())));
  QTextLayout tl("مرحبا بالعالم", QFont("DejaVu Sans", 12)); tl.beginLayout(); QTextLine line = tl.createLine(); tl.endLayout(); val("F.rtl", QString("arabic w=%1 rtl=%2").arg(qRound(line.naturalTextWidth())).arg(tl.text().isRightToLeft()));
  QApplication::setLayoutDirection(Qt::LeftToRight);
}
static void clipboard() {
  QClipboard *c = QGuiApplication::clipboard(); QMimeData *m = new QMimeData; m->setText("plain é☃"); m->setHtml("<b>bold</b>"); QImage i(4, 4, QImage::Format_RGB32); i.fill(Qt::red); m->setImageData(i); c->setMimeData(m); QTest::qWait(500);
  const QMimeData *got = c->mimeData(); val("F.clipboard", QString("text=%1 html=%2 img=%3 formats>2=%4").arg(got->text(), got->html()).arg(got->hasImage()).arg(got->formats().size() > 2));
  c->setText("sel", QClipboard::Selection); val("F.clipboard", QString("selection=%1 supports=%2").arg(c->text(QClipboard::Selection)).arg(c->supportsSelection()));
}
static QString get(QNetworkAccessManager &nam, const QUrl &u, bool trust, QByteArray *post = nullptr) {
  QNetworkRequest rq(u); rq.setTransferTimeout(8000);
  QNetworkReply *r = post ? nam.post(rq, *post) : nam.get(rq); QEventLoop loop; QObject::connect(r, &QNetworkReply::finished, &loop, &QEventLoop::quit); QString ssl;
  QObject::connect(r, &QNetworkReply::sslErrors, [&](const QList<QSslError> &es) { for (auto &e : es) ssl += QString::number(e.error()) + ","; if (trust) r->ignoreSslErrors(); });
  QTimer::singleShot(10000, &loop, &QEventLoop::quit); loop.exec();
  const QByteArray body = r->readAll(); const QString s = QString("err=%1 code=%2 len=%3 ssl=%4").arg(int(r->error())).arg(r->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt()).arg(body.size()).arg(ssl); if (r->error()) say("note net " + r->errorString().toUtf8()); delete r; return s;
}
static void https() {
  val("F.https", QString("ssl=%1 version=%2 backend=%3").arg(QSslSocket::supportsSsl()).arg(QSslSocket::sslLibraryVersionString().left(10)).arg(QSslSocket::activeBackend()));
  QNetworkAccessManager nam; val("F.https", "http " + get(nam, QUrl("http://127.0.0.1:47831/"), false)); val("F.https", "big " + get(nam, QUrl("http://127.0.0.1:47831/big"), false)); val("F.https", "missing " + get(nam, QUrl("http://127.0.0.1:47831/missing"), false));
  QByteArray body("posted body"); val("F.https", "post " + get(nam, QUrl("http://127.0.0.1:47831/"), false, &body)); val("F.https", "untrusted " + get(nam, QUrl("https://127.0.0.1:47832/"), false)); val("F.https", "ignored " + get(nam, QUrl("https://127.0.0.1:47832/"), true));
  if (!cert.isEmpty()) { auto conf = QSslConfiguration::defaultConfiguration(); conf.addCaCertificates(cert); QSslConfiguration::setDefaultConfiguration(conf); QNetworkAccessManager n2; val("F.https", "trusted " + get(n2, QUrl("https://127.0.0.1:47832/big"), false)); }
  val("F.https", "localhost " + get(nam, QUrl("http://localhost:47831/"), false));
  val("F.https", QString("cas=%1").arg(QSslConfiguration::systemCaCertificates().size() > 10));
}
static void tcp() {
  auto echo = [](const QString &host, int port) { QTcpSocket s; s.connectToHost(host, port); const bool c = s.waitForConnected(8000); if (!c) return QString("connected=0 error=%1 %2").arg(int(s.error())).arg(s.errorString()); s.write("ping\n"); s.waitForBytesWritten(3000); s.waitForReadyRead(5000); return QString("connected=1 got=%1 peer=%2").arg(QString(s.readAll().trimmed())).arg(s.peerPort()); };
  val("F.tcp", "echo " + echo("127.0.0.1", 47833)); val("F.tcp", "name " + echo("localhost", 47833)); val("F.tcp", "closed " + echo("127.0.0.1", 47839));
  QTcpSocket s; QEventLoop l; QByteArray got; QObject::connect(&s, &QTcpSocket::connected, [&] { s.write("async\n"); }); QObject::connect(&s, &QTcpSocket::readyRead, [&] { got += s.readAll(); l.quit(); }); QObject::connect(&s, &QTcpSocket::errorOccurred, [&] { l.quit(); }); QTimer::singleShot(8000, &l, &QEventLoop::quit); s.connectToHost("127.0.0.1", 47833); l.exec(); val("F.tcp", "async " + QString(got.trimmed()) + " state=" + QString::number(s.state()));
  QTcpServer srv; const bool lis = srv.listen(QHostAddress::LocalHost, 47835); val("F.tcp", QString("listen=%1 err=%2").arg(lis).arg(lis ? "" : srv.errorString()));
  if (lis) { QTcpSocket c2; c2.connectToHost("127.0.0.1", 47835); const bool n = srv.waitForNewConnection(5000); val("F.tcp", QString("accepted=%1").arg(n)); }
  QUdpSocket u; const bool b = u.bind(QHostAddress::LocalHost, 47836); u.writeDatagram("dg", QHostAddress::LocalHost, 47836); const bool r = u.waitForReadyRead(3000); val("F.tcp", QString("udp bind=%1 read=%2").arg(b).arg(r));
  QHostInfo hi = QHostInfo::fromName("localhost"); val("F.tcp", QString("resolve=%1 n>0=%2").arg(hi.error()).arg(!hi.addresses().isEmpty()));
}
static void dl() {
  void *h = dlopen("libQt6Core.so.6", RTLD_NOW); val("D.dlopen", QString("handle=%1 %2").arg(h != nullptr).arg(h ? "" : dlerror()));
  QLibrary lib("nothing"); val("D.dlopen", QString("qlibrary=%1").arg(lib.load()));
  QPluginLoader pl("/nowhere/p.so"); val("D.dlopen", QString("plugin=%1").arg(pl.load()));
}
static void plugins() {
  auto list = [](const QList<QByteArray> &l) { QByteArrayList s(l.begin(), l.end()); return QString(s.join(',')); };
  val("P.imageformats/qgif", "read=" + list(QImageReader::supportedImageFormats())); val("P.imageformats/qjpeg", "write=" + list(QImageWriter::supportedImageFormats()));
  QImage i(8, 8, QImage::Format_RGB32); i.fill(Qt::red);
  auto trip = [&](const char *id, const char *fmt) { QByteArray a; QBuffer b(&a); b.open(QIODevice::WriteOnly); const bool w = i.save(&b, fmt); const QImage back = QImage::fromData(a, fmt); val(id, QString("%1 wrote=%2 size=%3 px=%4").arg(fmt).arg(w).arg(back.width()).arg(back.isNull() ? "" : back.pixelColor(3, 3).name())); };
  trip("P.imageformats/qjpeg", "JPG"); trip("P.imageformats/qico", "ICO"); trip("M.Gui", "PNG"); trip("M.Gui", "BMP"); trip("M.Gui", "PPM"); trip("M.Gui", "XPM");
  QByteArray gif = QByteArray::fromBase64(GIF); val("P.imageformats/qgif", QString("size=%1").arg(QImage::fromData(gif).width()));
  const QImage svg = QImage::fromData(QByteArray("<svg xmlns='http://www.w3.org/2000/svg' width='6' height='6'><rect width='6' height='6' fill='blue'/></svg>")); val("P.imageformats/qsvg", svg.isNull() ? "null" : svg.pixelColor(2, 2).name());
  QFile f("/tmp/i.svg"); f.open(QIODevice::WriteOnly); f.write("<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16'><rect width='16' height='16' fill='lime'/></svg>"); f.close(); val("P.iconengines/qsvgicon", "px=" + QIcon("/tmp/i.svg").pixmap(32, 32).toImage().pixelColor(5, 5).name() + " size=" + QString::number(QIcon("/tmp/i.svg").pixmap(32, 32).width()));
  val("P.platforms/qwayland-generic", "platform=" + QGuiApplication::platformName());
  val("P.tls/qopensslbackend", "backends=" + QSslSocket::availableBackends().join(','));
  val("P.sqldrivers/qsqlite", "drivers=" + QSqlDatabase::drivers().join(','));
  say("note plugins theme=" + QByteArray(qgetenv("QT_QPA_PLATFORMTHEME")) + " icontheme=" + QIcon::themeName().toUtf8());
}

int main(int argc, char **argv) {
  QApplication app(argc, argv);
  QStringList a = app.arguments().mid(1);
  if (a == QStringList{"child"}) { QFile in, out; in.open(stdin, QIODevice::ReadOnly); out.open(stdout, QIODevice::WriteOnly); out.write("child got: " + in.readLine()); return 3; }
  app.setStyle("Fusion"); app.setFont(QFont("DejaVu Sans", 9)); app.setApplicationName("probe");
  const int c = a.indexOf("--cert"); if (c >= 0 && c + 1 < a.size()) { cert = a[c + 1]; a.remove(c, 2); }
  const std::pair<const char *, void (*)()> all[] = {{"completer", completer}, {"bigview", bigview}, {"richtext", richtext}, {"printpdf", printpdf}, {"svgrender", svgrender}, {"movie", movie}, {"concurrent", concurrent}, {"thread", thread}, {"timers", timers}, {"sqlite", sqlite}, {"settings", settings}, {"process", process}, {"dbus", dbus}, {"openurl", openurl}, {"dialogs", dialogs}, {"docks", docks}, {"mdi", mdi}, {"styles", styles}, {"dark", dark}, {"rtl", rtl}, {"clipboard", clipboard}, {"https", https}, {"tcp", tcp}, {"dlopen", dl}, {"plugins", plugins}};
  QWidget keep; keep.setWindowTitle("probe"); keep.resize(200, 100); keep.show(); QTest::qWaitForWindowExposed(&keep);
  for (auto &[name, fn] : all)
    if (a.isEmpty() ? QString(name) != "https" && QString(name) != "tcp" : a.contains(name)) { say(QByteArray("part ") + name); fn(); }
  say("probe-done");
  return 0;
}
