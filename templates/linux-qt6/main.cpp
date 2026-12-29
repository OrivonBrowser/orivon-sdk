// A Qt 6 window with a text field and a button that greets. The same source builds for Linux and for the web.
#include <QApplication>
#include <QLabel>
#include <QLineEdit>
#include <QPushButton>
#include <QVBoxLayout>
#include <QWidget>
#include <cstdio>

int main(int argc, char **argv)
{
  QApplication app(argc, argv);
  QWidget window;
  window.setWindowTitle("Hello");
  window.resize(480, 200);

  auto *name = new QLineEdit;
  name->setPlaceholderText("Your name");
  auto *button = new QPushButton("Greet");
  auto *greeting = new QLabel;
  QObject::connect(button, &QPushButton::clicked, [name, greeting] {
    greeting->setText("Hello, " + (name->text().isEmpty() ? QString("world") : name->text()));
    std::puts(greeting->text().toUtf8().constData());
    std::fflush(stdout);
  });

  auto *column = new QVBoxLayout(&window);
  column->addWidget(name);
  column->addWidget(button);
  column->addWidget(greeting);
  window.show();
  return app.exec();
}
