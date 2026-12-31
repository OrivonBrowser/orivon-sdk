// A part of a widget that is asked to be drawn again is that part: QWidget::update(QRect) hands its rectangle on by value.
#include <QApplication>
#include <QPaintEvent>
#include <QTimer>
#include <QWidget>
#include <cstdio>

class Plate : public QWidget {
  int turn = -1;
  const QRect parts[3] = {{40, 30, 20, 10}, {0, 0, 8, 22}, {200, 150, 100, 50}};
  void next () {
    if (++turn == 3) { std::puts("updates done"); std::fflush(stdout); return; }
    // A rectangle that is lost brings no paint event at all.
    QTimer::singleShot(2000, this, [this, now = turn] { if (turn == now) { std::printf("part %d was not drawn\n", now); std::fflush(stdout); next(); } });
    update(parts[turn]);
  }
  void paintEvent (QPaintEvent *event) override {
    if (turn < 0 || turn > 2) return;
    const QRect r = event->rect();
    std::printf("part %d drawn %d,%d %dx%d\n", turn, r.x(), r.y(), r.width(), r.height());
    std::fflush(stdout);
    QTimer::singleShot(0, this, [this] { next(); });
  }
public:
  void begin () { next(); }
};

int main (int argc, char **argv) {
  QApplication app(argc, argv);
  Plate plate;
  plate.resize(400, 300);
  plate.show();
  QTimer::singleShot(3000, &plate, [&] { plate.begin(); });
  return app.exec();
}
