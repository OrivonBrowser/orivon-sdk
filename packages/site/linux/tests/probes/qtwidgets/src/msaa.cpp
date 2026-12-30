// A program whose default surface format asks for multisampling, as Qt's 2D painting example does: what the window
// shows must not depend on it. MODE 0: widgets alone, 1: with a QOpenGLWidget inside, 2: a QOpenGLWindow.
#include <QtWidgets>
#include <QOpenGLWidget>
#include <QOpenGLWindow>
#include <QOpenGLContext>
#include <QOpenGLFunctions>
#include "common.h"

static void report(const char *who) {
  auto *gl = QOpenGLContext::currentContext()->functions();
  GLint samples = 0; gl->glGetIntegerv(GL_SAMPLES, &samples);
  say(QByteArray("msaa ") + who + " samples=" + QByteArray::number(samples) + " error=" + QByteArray::number(int(gl->glGetError())));
}
struct Inner : QOpenGLWidget {
  void paintGL() override {
    auto *gl = context()->functions(); gl->glClearColor(1, 0, 0, 1); gl->glClear(GL_COLOR_BUFFER_BIT);
    static bool once = false; if (!once) { once = true; report("widget"); }
  }
};
struct Window : QOpenGLWindow {
  void paintGL() override {
    auto *gl = context()->functions(); gl->glClearColor(1, 0, 0, 1); gl->glClear(GL_COLOR_BUFFER_BIT);
    static bool once = false; if (!once) { once = true; report("window"); }
  }
};
int main(int argc, char **argv) {
  QSurfaceFormat fmt; fmt.setSamples(qEnvironmentVariableIntValue("S")); QSurfaceFormat::setDefaultFormat(fmt);
  QApplication app(argc, argv);
  const int mode = qEnvironmentVariableIntValue("MODE");
  if (mode == 2) { Window w; w.resize(800, 600); w.show(); return app.exec(); }
  QWidget w; w.resize(800, 600); w.setStyleSheet("background: #00c000");
  auto *layout = new QVBoxLayout(&w);
  layout->addWidget(new QLabel("plain widgets"));
  if (mode == 1) layout->addWidget(new Inner); else layout->addStretch();
  w.show();
  return app.exec();
}
