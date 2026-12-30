// QFileDialog's static calls: o asks to open a file, s to save one; what comes back is printed, with the content read.
#include <QApplication>
#include <QFile>
#include <QFileDialog>
#include <QKeyEvent>
#include <QWidget>
#include <cstdio>

struct Window : QWidget {
  void keyPressEvent(QKeyEvent *e) override {
    if (e->key() == Qt::Key_O) {
      const QString path = QFileDialog::getOpenFileName(this, "Open a text", QString(), "Text (*.txt)");
      std::printf("qt open [%s]\n", path.toUtf8().constData());
      QFile f(path);
      if (f.open(QIODevice::ReadOnly)) std::printf("qt read [%s]\n", f.readAll().left(60).constData());
    }
    if (e->key() == Qt::Key_S) {
      const QString path = QFileDialog::getSaveFileName(this, "Save as", "saved.txt");
      std::printf("qt save [%s]\n", path.toUtf8().constData());
      QFile f(path);
      if (!path.isEmpty() && f.open(QIODevice::WriteOnly)) std::printf("qt wrote %lld\n", (long long) f.write("from qt\n"));
    }
    std::fflush(stdout);
  }
};

int main(int argc, char **argv) {
  QApplication app(argc, argv);
  Window w;
  w.setWindowTitle("qtfile");
  w.resize(480, 200);
  w.show();
  std::puts("qt ready");
  std::fflush(stdout);
  return app.exec();
}
