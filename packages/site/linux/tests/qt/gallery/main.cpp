// galleryshot [picture.ppm]: the gallery as its own main shows it. With a file it is grabbed once laid out; without one
// it runs, for a compositor to take the picture. What differs between two runs is held still.
#include <QApplication>
#include <QDateTimeEdit>
#include <QScreen>
#include <QStyle>
#include <QStyleHints>
#include <QTimer>
#include <QTreeView>
#include <cstdio>
#include "widgetgallery.h"

int main(int argc, char *argv[])
{
    QApplication app(argc, argv);
    app.styleHints()->setColorScheme(Qt::ColorScheme::Dark);
    app.setCursorFlashTime(0);
    WidgetGallery gallery;
    gallery.show();
    if (auto *date = gallery.findChild<QDateTimeEdit *>("dateTimeEdit"))
        date->setDateTime(QDateTime(QDate(2026, 1, 1), QTime(12, 0)));
    // The progress bar moves with a clock, and the tree shows the dates of this machine's files.
    for (auto *timer : gallery.findChildren<QTimer *>())
        timer->stop();
    for (auto *tree : gallery.findChildren<QTreeView *>())
        tree->setColumnHidden(3, true);
    if (app.arguments().size() < 2)
        return app.exec();
    app.processEvents();
    std::printf("platform %s, style %s, font %s %.1f, dpi %.0f\n", qPrintable(app.platformName()),
                qPrintable(app.style()->name()), qPrintable(app.font().family()), app.font().pointSizeF(),
                app.primaryScreen()->logicalDotsPerInch());
    const bool saved = gallery.grab().save(app.arguments().at(1), "PPM");
    std::printf("gallery %dx%d %s\n", gallery.width(), gallery.height(), saved ? "saved" : "NOT SAVED");
    return saved ? 0 : 1;
}
