// fingers: a Flickable, a PinchArea and a PinchHandler told by finger; --compose names Qt's compose input context.
#include <QtWidgets>
#include <QQmlApplicationEngine>
#include <cstdio>
int main (int argc, char **argv) {
  setvbuf (stdout, nullptr, _IOLBF, 0);
  QApplication app (argc, argv);
  for (const auto &plugin : QPluginLoader::staticPlugins ()) {
    const QString name = plugin.metaData ()["className"].toString ();
    if (name.contains ("InputContext")) printf ("plugin %s\n", qPrintable (name));
  }
  printf ("module %s\n", qgetenv ("QT_IM_MODULE").constData ());
  if (app.arguments ().contains ("--edit")) {
    QLineEdit edit; edit.resize (400, 60); edit.show (); edit.setFocus ();
    QObject::connect (&edit, &QLineEdit::textChanged, [] (const QString &t) { printf ("text [%s]\n", qPrintable (t)); });
    printf ("ready\n");
    return app.exec ();
  }
  QQmlApplicationEngine engine;
  engine.loadFromModule ("Fingers", "Main");
  return app.exec ();
}
