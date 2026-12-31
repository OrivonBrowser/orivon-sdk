// The browser turns dark, then light, while a widgets program runs: Qt's colour scheme and the window's own colours
// follow, as they do on a Linux desktop.
#include <QApplication>
#include <QLabel>
#include <QPushButton>
#include <QStyle>
#include <QStyleHints>
#include <QTimer>
#include <QVBoxLayout>
#include <cstdio>

int main(int argc, char **argv)
{
    QApplication app(argc, argv);
    QWidget window;
    QVBoxLayout layout(&window);
    QLabel label("The window's own colours");
    QPushButton button("A button");
    layout.addWidget(&label);
    layout.addWidget(&button);
    window.show();

    QString last;
    QTimer poll;
    QObject::connect(&poll, &QTimer::timeout, [&] {
        const auto scheme = app.styleHints()->colorScheme();
        const QColor painted = window.grab().toImage().pixelColor(2, 2);
        const QString now = QString("scheme %1 window %2")
            .arg(scheme == Qt::ColorScheme::Dark ? "dark" : "light",
                 painted.lightness() < 128 ? "dark" : "light");
        if (now != last) {
            last = now;
            printf("%s\n", qPrintable(now));
            printf("  style %s palette %s\n", qPrintable(app.style()->name()), qPrintable(app.palette().color(QPalette::Window).name()));
            fflush(stdout);
        }
    });
    poll.start(300);
    return app.exec();
}
