// The places Qt's file dialog starts from and walks: home, the temporary folder, the working folder and "/". Completing "/"
// in the dialog lists what a listing of "/" holds, and going back and forth through three folders returns to each.
#include <QApplication>
#include <QCompleter>
#include <QDir>
#include <QFileDialog>
#include <QFileSystemModel>
#include <QLineEdit>
#include <QToolButton>
#include <QTimer>
#include <QTest>
#include <cstdio>

int main(int argc, char **argv)
{
    QApplication app(argc, argv);
    for (const QString &path : {QDir::homePath(), QDir::tempPath(), QDir::currentPath()})
        printf("place %s exists %d\n", qPrintable(path), QDir(path).exists());
    QTimer::singleShot(0, [&] {
        QFileDialog dialog(nullptr, "places", QDir::tempPath());
        dialog.setOption(QFileDialog::DontUseNativeDialog);
        dialog.show();
        auto *model = dialog.findChild<QFileSystemModel *>("qt_filesystem_model");
        auto *edit = dialog.findChild<QLineEdit *>("fileNameEdit");
        QTest::qWait(1000);
        for (const char c : {'/'})
            QTest::keyPress(edit, c);
        const auto listed = QDir("/").entryList(model->filter());
        QTest::qWait(3000);
        auto *completions = edit->completer()->completionModel();
        QStringList shown;
        for (int row = 0; row < completions->rowCount(); ++row)
            shown << completions->index(row, 0).data().toString();
        printf("root listed %d [%s]\nroot completed %d [%s]\n", int(listed.size()), qPrintable(listed.join(' ')), int(shown.size()), qPrintable(shown.join(' ')));
        printf("root %s\n", listed.size() == shown.size() ? "same" : "differs");
        QFileDialog history(nullptr, "history", "/");
        history.setOption(QFileDialog::DontUseNativeDialog);
        auto *back = history.findChild<QToolButton *>("backButton");
        auto *forward = history.findChild<QToolButton *>("forwardButton");
        history.setDirectory(QDir::tempPath());
        history.setDirectory(QDir::homePath());
        back->click();
        const QString first = history.directory().absolutePath();
        back->click();
        const QString second = history.directory().absolutePath();
        forward->click();
        printf("history back %s back %s forward %s\n", qPrintable(first), qPrintable(second), qPrintable(history.directory().absolutePath()));
        fflush(stdout);
        app.quit();
    });
    return app.exec();
}
