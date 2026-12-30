// What the set's QtBase must do: a link goes to the portal, and the page's dark setting gives a dark palette.
#include <QApplication>
#include <QDesktopServices>
#include <QKeyEvent>
#include <QStyleHints>
#include <QUrl>
#include <QWidget>
#include <cstdio>

static void tell()
{
  const auto scheme = QGuiApplication::styleHints()->colorScheme();
  std::printf("scheme %s\n", scheme == Qt::ColorScheme::Dark ? "dark" : scheme == Qt::ColorScheme::Light ? "light" : "unknown");
  std::printf("palette %s\n", QApplication::palette().window().color().lightness() < 128 ? "dark" : "light");
  std::fflush(stdout);
}

class Window : public QWidget {
protected:
  void keyPressEvent(QKeyEvent *e) override
  {
    if (e->key() != Qt::Key_O) return;
    std::printf("%sok qt-openurl\n", QDesktopServices::openUrl(QUrl("https://example.org/from-qt")) ? "" : "not ");
    std::fflush(stdout);
  }
  void changeEvent(QEvent *e) override
  {
    if (e->type() == QEvent::PaletteChange) tell();
    QWidget::changeEvent(e);
  }
};

int main(int argc, char **argv)
{
  QApplication app(argc, argv);
  Window window;
  window.resize(400, 300);
  window.show();
  tell();
  QObject::connect(app.styleHints(), &QStyleHints::colorSchemeChanged, &window, [] { tell(); });
  std::puts("ready");
  std::fflush(stdout);
  return app.exec();
}
