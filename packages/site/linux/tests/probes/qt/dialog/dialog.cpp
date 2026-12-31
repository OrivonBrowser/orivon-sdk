// Qt's own file dialog on a folder of many files: how long until every name is listed. Argument: where the files are made.
#include <QApplication>
#include <QDir>
#include <QElapsedTimer>
#include <QFile>
#include <QFileDialog>
#include <QFileSystemModel>
#include <QListView>
#include <QTimer>
#include <cstdio>

int main(int argc, char **argv)
{
    QApplication app(argc, argv);
    const QString folder = argc > 1 ? argv[1] : "/tmp/many";
    QDir().mkpath(folder);
    for (int i = 0; i < 300; ++i) {
        QFile file(folder + QString("/file%1.txt").arg(i, 3, 10, QChar('0')));
        if (!file.open(QIODevice::WriteOnly))
            return 2;
        file.write("x");
    }
    QElapsedTimer time;
    time.start();
    int stats = 0;
    for (const QFileInfo &info : QDir(folder).entryInfoList(QDir::Files))
        stats += info.size() > 0 && info.lastModified().isValid() && info.permissions() != 0;
    printf("stat of %d files: %lld ms\n", stats, static_cast<long long>(time.elapsed()));

    QFileDialog dialog;
    dialog.setOption(QFileDialog::DontUseNativeDialog);
    time.restart();
    dialog.setDirectory(folder);
    dialog.show();
    auto *model = dialog.findChild<QFileSystemModel *>();
    auto *list = dialog.findChild<QListView *>("listView");
    int last = -1;
    QTimer poll;
    QObject::connect(&poll, &QTimer::timeout, [&] {
        const int rows = list->model()->rowCount(list->rootIndex());
        if (rows != last) {
            last = rows;
            printf("rows %d at %lld ms\n", rows, static_cast<long long>(time.elapsed()));
            fflush(stdout);
        }
        if (rows == 300) {
            puts("listed");
            fflush(stdout);
            poll.stop();
        }
    });
    Q_UNUSED(model);
    poll.start(20);
    return app.exec();
}
