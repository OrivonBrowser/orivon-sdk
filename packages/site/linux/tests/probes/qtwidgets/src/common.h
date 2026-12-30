// A probe prints "v <claim> <value>" (compared with the same program on Linux) and "ok/not ok <claim> <seen>".
#pragma once
#include <QtCore>
#include <cstdio>
inline void say(const QByteArray &line) { fputs(line.constData(), stdout); fputc('\n', stdout); fflush(stdout); }
inline void val(const char *id, const QString &v) { say("v " + QByteArray(id) + ' ' + v.simplified().toUtf8()); }
inline void val(const char *id, long long v) { val(id, QString::number(v)); }
inline void check(const char *id, bool good, const QString &seen = {}) { say((good ? "ok " : "not ok ") + QByteArray(id) + ' ' + seen.simplified().toUtf8()); }
// A picture on stdout, so that it reaches the judge from a tab as from a terminal.
inline void picture(const char *name, const QByteArray &png) {
  const QByteArray text = png.toBase64();
  say("picture-begin " + QByteArray(name));
  for (int i = 0; i < text.size(); i += 4000) { say("P " + text.mid(i, 4000)); if ((i / 4000) % 8 == 7) QThread::msleep(20); }
  say("picture-end " + QByteArray(name));
}
