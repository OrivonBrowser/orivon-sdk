// widgets: QQuickWidget, QOpenGLWidget and QRhiWidget beside ordinary widgets in one window, each read back.
#include <QApplication>
#include <QHBoxLayout>
#include <QLabel>
#include <QOpenGLFunctions>
#include <QOpenGLWidget>
#include <QQuickItem>
#include <QQuickWidget>
#include <QRhiWidget>
#include <QTimer>
#include <rhi/qrhi.h>
#include <cstdio>

class Gl : public QOpenGLWidget, protected QOpenGLFunctions {
    void initializeGL() override { initializeOpenGLFunctions(); }
    void paintGL() override { glClearColor(0, 1, 0, 1); glClear(GL_COLOR_BUFFER_BIT); }
};
class Rhi : public QRhiWidget {
    void initialize(QRhiCommandBuffer *) override {}
    void render(QRhiCommandBuffer *cb) override {
        cb->beginPass(renderTarget(), Qt::blue, { 1.0f, 0 });
        cb->endPass();
    }
};

static void check(const char *id, const QImage &image, const QColor &want)
{
    const QColor seen = image.valid(image.width() / 2, image.height() / 2) ? image.pixelColor(image.width() / 2, image.height() / 2) : QColor();
    const bool ok = seen.isValid() && qAbs(seen.red() - want.red()) < 12 && qAbs(seen.green() - want.green()) < 12 && qAbs(seen.blue() - want.blue()) < 12;
    std::printf("%s widgets:%s %s %dx%d\n", ok ? "ok" : "not ok", id, seen.name().toUtf8().constData(), image.width(), image.height());
    std::fflush(stdout);
}

int main(int argc, char *argv[])
{
    QApplication app(argc, argv);
    QWidget window;
    window.resize(800, 300);
    auto *row = new QHBoxLayout(&window);
    auto *label = new QLabel("label");
    label->setStyleSheet("background: #ffff00");
    auto *quick = new QQuickWidget;
    quick->setResizeMode(QQuickWidget::SizeRootObjectToView);
    quick->setSource(QUrl("qrc:/scene.qml"));
    auto *gl = new Gl;
    auto *rhi = new Rhi;
    for (QWidget *w : { static_cast<QWidget *>(label), static_cast<QWidget *>(quick), static_cast<QWidget *>(gl), static_cast<QWidget *>(rhi) }) {
        w->setMinimumSize(150, 150);
        row->addWidget(w);
    }
    window.show();
    const bool again = app.arguments().contains("resize");
    auto report = [&] {
        check("label", label->grab().toImage(), QColor("#ffff00"));
        check("qquickwidget", quick->grabFramebuffer(), QColor("#ff0000"));
        check("qopenglwidget", gl->grabFramebuffer(), QColor("#00ff00"));
        check("qrhiwidget", rhi->grabFramebuffer(), QColor("#0000ff"));
        std::printf("widgets done\n");
        std::fflush(stdout);
    };
    QTimer::singleShot(1500, &window, [&] {
        if (!again)
            return report();
        window.resize(700, 400);
        QTimer::singleShot(1000, &window, report);
    });
    return app.exec();
}
