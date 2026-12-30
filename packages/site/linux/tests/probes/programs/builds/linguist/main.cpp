#include <QApplication>
#include <QLabel>
int main (int argc, char **argv) { QApplication app(argc, argv); QLabel l(QObject::tr("Hello")); l.show(); return app.exec(); }
