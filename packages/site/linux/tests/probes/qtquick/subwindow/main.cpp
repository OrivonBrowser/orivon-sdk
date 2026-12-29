// Child windows of a parent that never draws, as qtdeclarative's tst_scenegraph::manyWindows makes them: each is exposed.
#include <QGuiApplication>
#include <QElapsedTimer>
#include <QQuickView>
#include <cstdio>

int main(int argc, char **argv)
{
    QGuiApplication app(argc, argv);
    // Toplevel rounds and child rounds in turn, as the test does: each window of a round goes before the next.
    const QByteArray rounds = argc > 1 ? QByteArray(argv[1]) : QByteArray("tctctc");
    for (int round = 0; round < rounds.size(); ++round) {
        const bool child = rounds[round] == 'c';
        QScopedPointer<QWindow> parent;
        if (child) {
            parent.reset(new QWindow);
            parent->resize(200, 200);
            parent->show();
        }
        QList<QQuickView *> views;
        for (int i = 0; i < 4; ++i) {
            auto *view = new QQuickView(parent.data());
            view->setColor(Qt::red);
            view->setGeometry((i % 2) * 100, (i / 2) * 100, 100, 100);
            view->show();
            views << view;
        }
        QElapsedTimer time;
        time.start();
        int exposed = 0;
        while (time.elapsed() < 5000 && exposed < 4) {
            app.processEvents(QEventLoop::WaitForMoreEvents, 50);
            exposed = 0;
            for (auto *view : views)
                exposed += view->isExposed();
        }
        printf("%s subwindow:%s-%d exposed %d of 4 in %lld ms, parent %d\n", exposed == 4 ? "ok" : "not ok", child ? "child" : "toplevel", round, exposed,
               static_cast<long long>(time.elapsed()), parent ? parent->isExposed() : -1);
        for (auto *view : views)
            view->grabWindow();
        qDeleteAll(views);
    }
    printf("subwindow done\n");
    return 0;
}
