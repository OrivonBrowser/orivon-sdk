// A Qt program and the session: QtDBus calls and a signal of another object, a portal setting read, an address
// opened with QDesktopServices, and a change of light and dark while its window is shown.
#include <QtDBus>
#include <QtWidgets>
#include <cstdio>

static void check(const char *id, bool ok, const QString &seen = QString()) {
	std::printf("%s %s %s\n", ok ? "ok" : "not ok", id, ok ? "" : qPrintable(seen));
	std::fflush(stdout);
}

class Server : public QObject {
	Q_OBJECT
	Q_CLASSINFO("D-Bus Interface", "org.probe.Qt")
public slots:
	Q_SCRIPTABLE QString greet(const QString &who) { return "hello " + who; }
signals:
	Q_SCRIPTABLE void rang(int times);
};

class Ear : public QObject {
	Q_OBJECT
public:
	int heard = 0;
public slots:
	void rang(int times) { heard = times; }
	void setting(const QString &group, const QString &key, const QDBusVariant &value) {
		std::printf("setting %s %s %s\n", qPrintable(group), qPrintable(key), qPrintable(value.variant().toString()));
		std::fflush(stdout);
	}
};

int main(int argc, char **argv) {
	QApplication app(argc, argv);
	QWidget window;
	window.resize(300, 200);
	window.show();
	auto bus = QDBusConnection::sessionBus();
	check("qtdbus.connected", bus.isConnected(), bus.lastError().message());
	Server server;
	check("qtdbus.registerService", bus.registerService("org.probe.Qt"), bus.lastError().message());
	check("qtdbus.registerObject", bus.registerObject("/probe", &server, QDBusConnection::ExportScriptableContents), bus.lastError().message());
	QDBusInterface self("org.probe.Qt", "/probe", "org.probe.Qt", bus);
	QDBusPendingCallWatcher watcher(self.asyncCall("greet", "you"));
	QEventLoop wait;
	QObject::connect(&watcher, &QDBusPendingCallWatcher::finished, &wait, &QEventLoop::quit);
	QTimer::singleShot(5000, &wait, &QEventLoop::quit);
	wait.exec();
	QDBusPendingReply<QString> reply = watcher;
	check("qtdbus.call-own-object", reply.isValid() && reply.value() == "hello you", reply.error().message());
	Ear ear;
	bus.connect("org.probe.Qt", "/probe", "org.probe.Qt", "rang", &ear, SLOT(rang(int)));
	emit server.rang(3);
	QTimer::singleShot(1000, &wait, &QEventLoop::quit);
	wait.exec();
	check("qtdbus.signal", ear.heard == 3, QString::number(ear.heard));
	QDBusReply<QStringList> names = bus.interface()->registeredServiceNames();
	check("qtdbus.registeredServiceNames", names.isValid() && names.value().contains("org.freedesktop.portal.Desktop"), names.value().join(' '));
	QDBusInterface settings("org.freedesktop.portal.Desktop", "/org/freedesktop/portal/desktop", "org.freedesktop.portal.Settings", bus);
	QDBusReply<QDBusVariant> scheme = settings.call("ReadOne", "org.freedesktop.appearance", "color-scheme");
	check("qtdbus.portal-ReadOne", scheme.isValid(), scheme.error().message());
	auto hints = QGuiApplication::styleHints();
	std::printf("theme %s\n", qgetenv("QT_QPA_PLATFORMTHEME").constData());
	bus.connect("org.freedesktop.portal.Desktop", "/org/freedesktop/portal/desktop", "org.freedesktop.portal.Settings", "SettingChanged", &ear, SLOT(setting(QString,QString,QDBusVariant)));
	std::printf("scheme %d\n", int(hints->colorScheme()));
	QObject::connect(hints, &QStyleHints::colorSchemeChanged, [](Qt::ColorScheme now) { std::printf("changed %d\n", int(now)); std::fflush(stdout); });
	// Late, so that no click of the person can be taken for leave to open: the page has to ask.
	if (argc < 3) QTimer::singleShot(10000, [] { check("qt.openUrl", QDesktopServices::openUrl(QUrl("https://example.org/from-qt"))); });
	std::fflush(stdout);
	QTimer::singleShot(argc > 1 ? atoi(argv[1]) * 1000 : 25000, &app, &QApplication::quit);
	app.exec();
	std::printf("done\n");
	return 0;
}

#include "qtsession.moc"
