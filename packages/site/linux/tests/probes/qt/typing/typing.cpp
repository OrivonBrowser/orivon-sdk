// What a person types reaches a text field in the order it was typed. The field is slow to take a key (a program that is
// busy, as at its start), so that several events wait together. Prints "typed <text>" at each Return.
#include <QApplication>
#include <QLineEdit>
#include <QKeyEvent>
#include <QThread>
#include <QTimer>
#include <cstdio>

class Slow : public QLineEdit
{
protected:
    void keyPressEvent(QKeyEvent *event) override
    {
        QThread::msleep(150);
        QLineEdit::keyPressEvent(event);
    }
};

int main(int argc, char **argv)
{
    QApplication app(argc, argv);
    Slow field;
    QObject::connect(&field, &QLineEdit::returnPressed, [&field] {
        printf("typed %s\n", field.text().toUtf8().constData());
        fflush(stdout);
        field.clear();
    });
    field.resize(400, 40);
    field.show();
    QTimer::singleShot(500, [] { puts("ready"); fflush(stdout); });
    return app.exec();
}
