// The classes of Qt Widgets that are no widget: each does its work and prints what it got, compared with Linux.
#include <QtWidgets>
#include <QtTest/QTest>
#include <QtSvgWidgets/QGraphicsSvgItem>
#include <QtSvg/QSvgRenderer>
#include <QAccessibleWidget>
#include "common.h"

static QString rect(const QRectF &r) { return QString("%1,%2 %3x%4").arg(qRound(r.x())).arg(qRound(r.y())).arg(qRound(r.width())).arg(qRound(r.height())); }
static QString hex(const QImage &i) { return QCryptographicHash::hash(QByteArray(reinterpret_cast<const char *>(i.constBits()), i.sizeInBytes()), QCryptographicHash::Md5).toHex().left(8); }
static QImage canvas(int w = 120, int h = 80) { QImage i(w, h, QImage::Format_ARGB32_Premultiplied); i.fill(Qt::white); return i; }
// The colours a scene painted, so that the judge sees what was drawn without the font's rasteriser.
static QString painted(QGraphicsScene &s) {
  QImage i = canvas(); QPainter p(&i); s.render(&p, QRectF(0, 0, 120, 80), QRectF(0, 0, 120, 80)); p.end();
  int n = 0; quint64 sum = 0;
  for (int y = 0; y < i.height(); y++) for (int x = 0; x < i.width(); x++) { const QRgb c = i.pixel(x, y); if (c != qRgb(255, 255, 255)) { n++; sum += qRed(c) + 2 * qGreen(c) + 3 * qBlue(c); } }
  return QString("n=%1 sum=%2").arg(n).arg(sum);
}
static void items() {
  QGraphicsScene s(0, 0, 120, 80);
  auto look = [&](const char *id, QGraphicsItem *i) { s.addItem(i); val(id, rect(i->sceneBoundingRect()) + " " + painted(s) + QString(" hit=%1").arg(s.items(i->sceneBoundingRect().center()).contains(i))); s.removeItem(i); delete i; };
  auto *r = new QGraphicsRectItem(10, 10, 40, 30); r->setBrush(Qt::red); look("C.QGraphicsRectItem", r);
  auto *e = new QGraphicsEllipseItem(10, 10, 60, 40); e->setBrush(Qt::blue); e->setSpanAngle(270 * 16); look("C.QGraphicsEllipseItem", e);
  auto *l = new QGraphicsLineItem(5, 5, 100, 60); l->setPen(QPen(Qt::black, 4)); look("C.QGraphicsLineItem", l);
  auto *pg = new QGraphicsPolygonItem(QPolygonF() << QPointF(10, 60) << QPointF(60, 5) << QPointF(100, 60)); pg->setBrush(Qt::green); look("C.QGraphicsPolygonItem", pg);
  QPainterPath path; path.addEllipse(10, 10, 50, 50); path.addRect(30, 30, 60, 20); auto *pa = new QGraphicsPathItem(path); pa->setBrush(Qt::darkYellow); look("C.QGraphicsPathItem", pa);
  look("C.QAbstractGraphicsShapeItem", new QGraphicsRectItem(1, 1, 20, 20));
  QPixmap pm(30, 30); pm.fill(Qt::darkCyan); look("C.QGraphicsPixmapItem", new QGraphicsPixmapItem(pm));
  { auto *t = new QGraphicsSimpleTextItem("simple"); t->setPos(5, 5); s.addItem(t); val("C.QGraphicsSimpleTextItem", rect(t->sceneBoundingRect())); delete t; }
  { auto *t = new QGraphicsTextItem; t->setHtml("<b>rich</b> text"); t->setTextInteractionFlags(Qt::TextEditorInteraction); s.addItem(t); QTextCursor c = t->textCursor(); c.movePosition(QTextCursor::End); c.insertText("!"); val("C.QGraphicsTextItem", rect(t->sceneBoundingRect()) + " " + t->toPlainText()); delete t; }
  auto *g = new QGraphicsItemGroup; g->addToGroup(new QGraphicsRectItem(0, 0, 10, 10)); g->addToGroup(new QGraphicsRectItem(30, 30, 10, 10)); look("C.QGraphicsItemGroup", g);
  QSvgRenderer svg(QByteArray("<svg xmlns='http://www.w3.org/2000/svg' width='40' height='40'><circle cx='20' cy='20' r='18' fill='#c04'/></svg>")); auto *sv = new QGraphicsSvgItem; sv->setSharedRenderer(&svg); look("C.QGraphicsSvgItem", sv);
  auto effect = [&](const char *id, QGraphicsEffect *f) { auto *i = new QGraphicsRectItem(20, 20, 40, 30); i->setBrush(Qt::red); i->setGraphicsEffect(f); look(id, i); };
  effect("C.QGraphicsBlurEffect", new QGraphicsBlurEffect);
  { auto *f = new QGraphicsColorizeEffect; f->setColor(Qt::blue); effect("C.QGraphicsColorizeEffect", f); }
  { auto *f = new QGraphicsDropShadowEffect; f->setOffset(8, 8); f->setBlurRadius(6); effect("C.QGraphicsDropShadowEffect", f); }
  { auto *f = new QGraphicsOpacityEffect; f->setOpacity(0.4); effect("C.QGraphicsOpacityEffect", f); }
  effect("C.QGraphicsEffect", new QGraphicsOpacityEffect);
  { auto *i = new QGraphicsRectItem(0, 0, 40, 20); auto *rot = new QGraphicsRotation; rot->setAxis(Qt::YAxis); rot->setAngle(60); auto *sc = new QGraphicsScale; sc->setXScale(2); i->setTransformations({sc, rot}); i->setPos(20, 20); s.addItem(i); const QString both = rect(i->sceneBoundingRect()); val("C.QGraphicsRotation", both); val("C.QGraphicsScale", both); val("C.QGraphicsTransform", both); delete i; }
  { QGraphicsWidget *w = new QGraphicsWidget; s.addItem(w); auto *lin = new QGraphicsLinearLayout(Qt::Vertical); auto *a = new QGraphicsWidget; auto *b = new QGraphicsWidget; a->setMinimumSize(20, 20); b->setMinimumSize(40, 10); lin->addItem(a); lin->addItem(b); w->setLayout(lin); w->resize(80, 70); QCoreApplication::processEvents(); val("C.QGraphicsWidget", rect(w->geometry())); val("C.QGraphicsLinearLayout", rect(a->geometry()) + " " + rect(b->geometry())); val("C.QGraphicsLayout", QString("count=%1").arg(lin->count()));
    auto *grid = new QGraphicsGridLayout; auto *c = new QGraphicsWidget, *d = new QGraphicsWidget; c->setMinimumSize(10, 10); d->setMinimumSize(10, 10); grid->addItem(c, 0, 0); grid->addItem(d, 1, 1); auto *w2 = new QGraphicsWidget; w2->setLayout(grid); s.addItem(w2); w2->resize(90, 60); QCoreApplication::processEvents(); val("C.QGraphicsGridLayout", rect(c->geometry()) + " " + rect(d->geometry()));
    auto *anc = new QGraphicsAnchorLayout; auto *x = new QGraphicsWidget; x->setMinimumSize(10, 10); x->setMaximumSize(500, 500); anc->addCornerAnchors(x, Qt::TopLeftCorner, anc, Qt::TopLeftCorner); QGraphicsAnchor *an = anc->addAnchor(anc, Qt::AnchorRight, x, Qt::AnchorRight); an->setSpacing(12); anc->addAnchor(x, Qt::AnchorBottom, anc, Qt::AnchorBottom)->setSpacing(7); auto *w3 = new QGraphicsWidget; w3->setLayout(anc); s.addItem(w3); w3->resize(100, 50); QCoreApplication::processEvents(); val("C.QGraphicsAnchorLayout", rect(x->geometry())); val("C.QGraphicsAnchor", QString("s=%1").arg(an->spacing()));
    auto *obj = static_cast<QGraphicsObject *>(w); int moved = 0; QObject::connect(obj, &QGraphicsObject::xChanged, [&] { moved++; }); obj->setX(5); val("C.QGraphicsObject", QString("moved=%1").arg(moved)); delete w; delete w2; delete w3; }
  { auto *p = new QGraphicsProxyWidget; auto *b = new QPushButton("in a scene"); p->setWidget(b); s.addItem(p); QCoreApplication::processEvents(); val("C.QGraphicsProxyWidget", rect(p->sceneBoundingRect())); delete p; }
  { auto *i = s.addRect(0, 0, 10, 10); QTimeLine tl(100); QGraphicsItemAnimation a; a.setItem(i); a.setTimeLine(&tl); a.setPosAt(0, QPointF(0, 0)); a.setPosAt(1, QPointF(50, 20)); a.setStep(0.5); val("C.QGraphicsItemAnimation", QString("%1,%2").arg(i->x()).arg(i->y())); delete i; }
  val("C.QGraphicsScene", QString("items=%1 index=%2").arg(s.items().size()).arg(s.itemsBoundingRect().isNull()));
}
// What a scene's view turns the pointer into.
struct Watch : QGraphicsRectItem {
  QStringList got;
  Watch() : QGraphicsRectItem(0, 0, 100, 100) { setBrush(Qt::gray); setAcceptHoverEvents(true); setAcceptDrops(true); setFlag(ItemIsSelectable); setFlag(ItemIsMovable); }
  bool sceneEvent(QEvent *e) override {
    const auto t = e->type();
    if (t >= QEvent::GraphicsSceneMouseMove && t <= QEvent::GraphicsSceneResize) got << QString::number(t);
    return QGraphicsRectItem::sceneEvent(e);
  }
};
static void sceneEvents() {
  QGraphicsScene s(0, 0, 200, 200); auto *w = new Watch; s.addItem(w);
  QGraphicsView v(&s); v.setFrameShape(QFrame::NoFrame); v.setAlignment(Qt::AlignLeft | Qt::AlignTop); v.resize(200, 200); v.show(); QTest::qWaitForWindowExposed(&v);
  QWidget *vp = v.viewport();
  auto send = [&](QEvent::Type t, QPoint p, Qt::MouseButton b, Qt::MouseButtons bs) { QMouseEvent m(t, QPointF(p), vp->mapToGlobal(QPointF(p)), b, bs, Qt::NoModifier); QApplication::sendEvent(vp, &m); };
  auto took = [&](const char *id) { val(id, w->got.join(',')); w->got.clear(); };
  send(QEvent::MouseMove, {10, 10}, Qt::NoButton, {}); send(QEvent::MouseMove, {20, 20}, Qt::NoButton, {}); took("C.QGraphicsSceneHoverEvent");
  send(QEvent::MouseButtonPress, {20, 20}, Qt::LeftButton, Qt::LeftButton); send(QEvent::MouseMove, {40, 30}, Qt::NoButton, Qt::LeftButton); send(QEvent::MouseButtonRelease, {40, 30}, Qt::LeftButton, {}); took("C.QGraphicsSceneMouseEvent");
  QContextMenuEvent cm(QContextMenuEvent::Mouse, {30, 30}, vp->mapToGlobal(QPoint(30, 30))); QApplication::sendEvent(vp, &cm); took("C.QGraphicsSceneContextMenuEvent");
  QWheelEvent wh(QPointF(30, 30), vp->mapToGlobal(QPointF(30, 30)), {}, {0, 120}, Qt::NoButton, Qt::NoModifier, Qt::NoScrollPhase, false); QApplication::sendEvent(vp, &wh); took("C.QGraphicsSceneWheelEvent");
  QMimeData md; md.setText("x"); QDragEnterEvent de({30, 30}, Qt::CopyAction, &md, Qt::LeftButton, Qt::NoModifier); QApplication::sendEvent(vp, &de); QDragMoveEvent dm({32, 32}, Qt::CopyAction, &md, Qt::LeftButton, Qt::NoModifier); QApplication::sendEvent(vp, &dm); took("C.QGraphicsSceneDragDropEvent");
  QHelpEvent he(QEvent::ToolTip, {30, 30}, vp->mapToGlobal(QPoint(30, 30))); QApplication::sendEvent(vp, &he); val("C.QGraphicsSceneHelpEvent", QString("accepted=%1").arg(he.isAccepted()));
  QGraphicsWidget *gw = new QGraphicsWidget; s.addItem(gw); struct E : QObject { QStringList got; bool eventFilter(QObject *, QEvent *e) override { if (e->type() == QEvent::GraphicsSceneMove || e->type() == QEvent::GraphicsSceneResize) got << QString::number(e->type()); return false; } } f; gw->installEventFilter(&f); gw->setPos(3, 4); gw->resize(20, 20);
  val("C.QGraphicsSceneMoveEvent", f.got.value(0)); val("C.QGraphicsSceneResizeEvent", f.got.value(1)); val("C.QGraphicsSceneEvent", f.got.size());
}
static void layouts() {
  auto geo = [](std::initializer_list<QWidget *> ws) { QString t; for (QWidget *w : ws) t += rect(w->geometry()) + ";"; return t; };
  auto with = [&](const char *id, auto fill) { QWidget w; w.resize(1000, 700); QPushButton *a = new QPushButton("a"), *b = new QPushButton("bbbb"); QLineEdit *c = new QLineEdit; fill(&w, a, b, c); w.show(); QTest::qWaitForWindowExposed(&w); w.layout()->activate(); val(id, geo({a, b, c}) + QString(" hint=%1x%2").arg(w.sizeHint().width()).arg(w.sizeHint().height())); };
  with("C.QHBoxLayout", [](QWidget *w, QWidget *a, QWidget *b, QWidget *c) { auto *l = new QHBoxLayout(w); l->addWidget(a); l->addWidget(b, 2); l->addWidget(c, 1); });
  with("C.QVBoxLayout", [](QWidget *w, QWidget *a, QWidget *b, QWidget *c) { auto *l = new QVBoxLayout(w); l->addWidget(a); l->addStretch(1); l->addWidget(b); l->addSpacing(9); l->addWidget(c); });
  with("C.QBoxLayout", [](QWidget *w, QWidget *a, QWidget *b, QWidget *c) { auto *l = new QBoxLayout(QBoxLayout::RightToLeft, w); l->addWidget(a); l->addWidget(b); l->addWidget(c); });
  with("C.QGridLayout", [](QWidget *w, QWidget *a, QWidget *b, QWidget *c) { auto *l = new QGridLayout(w); l->addWidget(a, 0, 0); l->addWidget(b, 0, 1); l->addWidget(c, 1, 0, 1, 2); l->setColumnStretch(1, 3); });
  with("C.QFormLayout", [](QWidget *w, QWidget *a, QWidget *b, QWidget *c) { auto *l = new QFormLayout(w); l->addRow("one:", a); l->addRow("two:", b); l->addRow("three:", c); });
  with("C.QStackedLayout", [](QWidget *w, QWidget *a, QWidget *b, QWidget *c) { auto *l = new QStackedLayout(w); l->addWidget(a); l->addWidget(b); l->addWidget(c); l->setStackingMode(QStackedLayout::StackAll); });
  with("C.QLayout", [](QWidget *w, QWidget *a, QWidget *b, QWidget *c) { auto *l = new QHBoxLayout(w); l->setSizeConstraint(QLayout::SetFixedSize); l->setContentsMargins(1, 2, 3, 4); l->addWidget(a); l->addWidget(b); l->addWidget(c); });
  QSpacerItem sp(12, 7, QSizePolicy::Expanding); val("C.QSpacerItem", QString("%1x%2 %3").arg(sp.sizeHint().width()).arg(sp.sizeHint().height()).arg(int(sp.expandingDirections())));
  QWidget host; QPushButton btn("b", &host); QWidgetItem it(&btn); val("C.QWidgetItem", QString("%1x%2 empty=%3").arg(it.sizeHint().width()).arg(it.sizeHint().height()).arg(it.isEmpty()));
  QWidgetItemV2 it2(&btn); val("C.QWidgetItemV2", QString("%1x%2").arg(it2.minimumSize().width()).arg(it2.minimumSize().height()));
}
static void styles() {
  val("C.QStyle", QStyleFactory::keys().join(','));
  for (const QString &name : QStyleFactory::keys()) { std::unique_ptr<QStyle> s(QStyleFactory::create(name)); val("C.QCommonStyle", name + QString(" pm=%1,%2,%3").arg(s->pixelMetric(QStyle::PM_ScrollBarExtent)).arg(s->pixelMetric(QStyle::PM_ButtonMargin)).arg(s->pixelMetric(QStyle::PM_IndicatorWidth))); }
  struct P : QProxyStyle { P() : QProxyStyle("fusion") {} int pixelMetric(PixelMetric m, const QStyleOption *o, const QWidget *w) const override { return m == PM_ScrollBarExtent ? 31 : QProxyStyle::pixelMetric(m, o, w); } } proxy;
  QScrollBar bar; bar.setStyle(&proxy); val("C.QProxyStyle", QString("w=%1 base=%2").arg(bar.sizeHint().width()).arg(proxy.baseStyle()->name()));
  struct Pl : QStylePlugin { QStyle *create(const QString &k) override { return k == "mine" ? new QCommonStyle : nullptr; } } pl; std::unique_ptr<QStyle> mine(pl.create("mine")); val("C.QStylePlugin", QString::number(mine != nullptr));
  QStyle *fusion = QApplication::style();
  auto draw = [&](const char *id, QStyleOption &o, auto paint) { QImage i = canvas(); o.rect = QRect(5, 5, 110, 40); o.state = QStyle::State_Enabled | QStyle::State_Active; o.palette = QApplication::palette(); o.fontMetrics = QFontMetrics(QApplication::font()); o.direction = Qt::LeftToRight; QPainter p(&i); paint(p); p.end(); val(id, hex(i)); };
  { QStyleOptionButton o; o.features = QStyleOptionButton::DefaultButton; draw("C.QStyleOptionButton", o, [&](QPainter &p) { fusion->drawControl(QStyle::CE_PushButtonBevel, &o, &p); }); }
  { QStyleOptionComboBox o; o.editable = true; o.subControls = QStyle::SC_All; draw("C.QStyleOptionComboBox", o, [&](QPainter &p) { fusion->drawComplexControl(QStyle::CC_ComboBox, &o, &p); }); }
  { QStyleOptionSlider o; o.subControls = QStyle::SC_All; o.minimum = 0; o.maximum = 100; o.sliderPosition = 40; o.orientation = Qt::Horizontal; draw("C.QStyleOptionSlider", o, [&](QPainter &p) { fusion->drawComplexControl(QStyle::CC_Slider, &o, &p); }); }
  { QStyleOptionComplex o; o.subControls = QStyle::SC_All; val("C.QStyleOptionComplex", QString("type=%1 v=%2").arg(o.type).arg(o.version)); }
  { QStyleOptionSpinBox o; o.subControls = QStyle::SC_All; o.stepEnabled = QAbstractSpinBox::StepUpEnabled; draw("C.QStyleOptionSpinBox", o, [&](QPainter &p) { fusion->drawComplexControl(QStyle::CC_SpinBox, &o, &p); }); }
  { QStyleOptionToolButton o; o.subControls = QStyle::SC_ToolButton; o.arrowType = Qt::DownArrow; o.features = QStyleOptionToolButton::Arrow; draw("C.QStyleOptionToolButton", o, [&](QPainter &p) { fusion->drawComplexControl(QStyle::CC_ToolButton, &o, &p); }); }
  { QStyleOptionTitleBar o; o.subControls = QStyle::SC_All; o.titleBarFlags = Qt::Window | Qt::WindowTitleHint | Qt::WindowCloseButtonHint | Qt::WindowSystemMenuHint; draw("C.QStyleOptionTitleBar", o, [&](QPainter &p) { fusion->drawComplexControl(QStyle::CC_TitleBar, &o, &p); }); }
  { QStyleOptionDockWidget o; o.title = "dock"; o.closable = true; draw("C.QStyleOptionDockWidget", o, [&](QPainter &p) { fusion->drawControl(QStyle::CE_DockWidgetTitle, &o, &p); }); }
  { QStyleOptionFocusRect o; o.backgroundColor = Qt::white; draw("C.QStyleOptionFocusRect", o, [&](QPainter &p) { fusion->drawPrimitive(QStyle::PE_FrameFocusRect, &o, &p); }); }
  { QStyleOptionFrame o; o.lineWidth = 2; o.frameShape = QFrame::StyledPanel; draw("C.QStyleOptionFrame", o, [&](QPainter &p) { fusion->drawPrimitive(QStyle::PE_FrameLineEdit, &o, &p); }); }
  { QStyleOptionGraphicsItem o; val("C.QStyleOptionGraphicsItem", QString("lod=%1").arg(o.levelOfDetailFromTransform(QTransform().scale(2, 2)))); }
  { QStyleOptionGroupBox o; o.text = "group"; o.subControls = QStyle::SC_All; o.lineWidth = 1; draw("C.QStyleOptionGroupBox", o, [&](QPainter &p) { fusion->drawComplexControl(QStyle::CC_GroupBox, &o, &p); }); }
  { QStyleOptionHeader o; o.text = "head"; o.sortIndicator = QStyleOptionHeader::SortDown; draw("C.QStyleOptionHeader", o, [&](QPainter &p) { fusion->drawControl(QStyle::CE_Header, &o, &p); }); }
  { QStyleOptionHeaderV2 o; o.textElideMode = Qt::ElideRight; o.text = "a very long header text that must be elided"; draw("C.QStyleOptionHeaderV2", o, [&](QPainter &p) { fusion->drawControl(QStyle::CE_HeaderLabel, &o, &p); }); }
  { QStyleOptionMenuItem o; o.text = "item\tCtrl+X"; o.checkType = QStyleOptionMenuItem::NonExclusive; o.checked = true; o.menuItemType = QStyleOptionMenuItem::Normal; o.menuRect = QRect(0, 0, 120, 80); draw("C.QStyleOptionMenuItem", o, [&](QPainter &p) { fusion->drawControl(QStyle::CE_MenuItem, &o, &p); }); }
  { QStyleOptionProgressBar o; o.minimum = 0; o.maximum = 10; o.progress = 7; o.text = "70%"; o.textVisible = true; draw("C.QStyleOptionProgressBar", o, [&](QPainter &p) { fusion->drawControl(QStyle::CE_ProgressBar, &o, &p); }); }
  { QStyleOptionRubberBand o; o.shape = QRubberBand::Rectangle; draw("C.QStyleOptionRubberBand", o, [&](QPainter &p) { fusion->drawControl(QStyle::CE_RubberBand, &o, &p); }); }
  { QStyleOptionSizeGrip o; o.corner = Qt::BottomRightCorner; draw("C.QStyleOptionSizeGrip", o, [&](QPainter &p) { fusion->drawControl(QStyle::CE_SizeGrip, &o, &p); }); }
  { QStyleOptionTab o; o.text = "tab"; o.shape = QTabBar::RoundedNorth; draw("C.QStyleOptionTab", o, [&](QPainter &p) { fusion->drawControl(QStyle::CE_TabBarTab, &o, &p); }); }
  { QStyleOptionTabBarBase o; o.shape = QTabBar::RoundedNorth; draw("C.QStyleOptionTabBarBase", o, [&](QPainter &p) { fusion->drawPrimitive(QStyle::PE_FrameTabBarBase, &o, &p); }); }
  { QStyleOptionTabWidgetFrame o; o.lineWidth = 1; o.shape = QTabBar::RoundedNorth; draw("C.QStyleOptionTabWidgetFrame", o, [&](QPainter &p) { fusion->drawPrimitive(QStyle::PE_FrameTabWidget, &o, &p); }); }
  { QStyleOptionToolBar o; draw("C.QStyleOptionToolBar", o, [&](QPainter &p) { fusion->drawControl(QStyle::CE_ToolBar, &o, &p); }); }
  { QStyleOptionToolBox o; o.text = "box"; draw("C.QStyleOptionToolBox", o, [&](QPainter &p) { fusion->drawControl(QStyle::CE_ToolBoxTab, &o, &p); }); }
  { QStyleOptionViewItem o; o.text = "view item"; o.features = QStyleOptionViewItem::HasDisplay | QStyleOptionViewItem::HasCheckIndicator; o.checkState = Qt::Checked; draw("C.QStyleOptionViewItem", o, [&](QPainter &p) { fusion->drawControl(QStyle::CE_ItemViewItem, &o, &p); }); }
  { QStyleHintReturnMask m; val("C.QStyleHintReturnMask", QString("t=%1").arg(m.type)); QStyleHintReturnVariant v; val("C.QStyleHintReturnVariant", QString("t=%1").arg(v.type)); }
  { QImage i = canvas(); QWidget w; w.resize(120, 80); QStylePainter sp(&i, &w); QStyleOptionButton o; o.initFrom(&w); o.text = "painter"; sp.drawControl(QStyle::CE_PushButtonLabel, o); sp.end(); val("C.QStylePainter", QString("drew=%1").arg(i != canvas())); }
}
static void delegates() {
  QStandardItemModel m(2, 2); m.setData(m.index(0, 0), 5); m.setData(m.index(0, 1), QDate(2020, 1, 2)); m.setData(m.index(1, 0), true); m.setData(m.index(1, 1), "text");
  QTableView view; view.setModel(&m); view.show(); QTest::qWaitForWindowExposed(&view);
  auto edit = [&](QAbstractItemDelegate *d, int r, int c) { QStyleOptionViewItem o; o.rect = QRect(0, 0, 90, 30); o.font = view.font(); o.fontMetrics = view.fontMetrics(); std::unique_ptr<QWidget> e(d->createEditor(view.viewport(), o, m.index(r, c))); if (!e) return QString("none"); d->setEditorData(e.get(), m.index(r, c)); const QSize h = d->sizeHint(o, m.index(r, c)); d->setModelData(e.get(), &m, m.index(r, c)); return QString("%1 %2 %3x%4").arg(e->metaObject()->className()).arg(m.index(r, c).data().toString()).arg(h.width()).arg(h.height()); };
  QStyledItemDelegate sd; val("C.QStyledItemDelegate", edit(&sd, 0, 0) + " | " + edit(&sd, 0, 1) + " | " + edit(&sd, 1, 0));
  QItemDelegate id; val("C.QItemDelegate", edit(&id, 0, 0) + " | " + edit(&id, 1, 1));
  QAbstractItemDelegate *ad = &sd; val("C.QAbstractItemDelegate", edit(ad, 1, 1));
  QItemEditorFactory factory; factory.registerEditor(QMetaType::Int, new QStandardItemEditorCreator<QSlider>()); sd.setItemEditorFactory(&factory); val("C.QStandardItemEditorCreator", edit(&sd, 0, 0));
  struct C : QItemEditorCreatorBase { QWidget *createWidget(QWidget *p) const override { return new QDial(p); } QByteArray valuePropertyName() const override { return "value"; } };
  factory.registerEditor(QMetaType::Int, new QItemEditorCreator<QScrollBar>("value")); val("C.QItemEditorCreator", edit(&sd, 0, 0));
}
static void gestures() {
  QPanGesture pan; pan.setOffset({10, 5}); pan.setLastOffset({4, 1}); val("C.QPanGesture", QString("d=%1,%2").arg(pan.delta().x()).arg(pan.delta().y()));
  QPinchGesture pinch; pinch.setScaleFactor(1.5); pinch.setRotationAngle(30); val("C.QPinchGesture", QString("%1 %2 %3").arg(pinch.scaleFactor()).arg(pinch.rotationAngle()).arg(int(pinch.changeFlags())));
  QSwipeGesture swipe; swipe.setSwipeAngle(100); val("C.QSwipeGesture", QString("%1,%2").arg(int(swipe.horizontalDirection())).arg(int(swipe.verticalDirection())));
  QTapGesture tap; tap.setPosition({3, 4}); val("C.QTapGesture", QString::number(tap.position().y()));
  QTapAndHoldGesture th; th.setTimeout(321); val("C.QTapAndHoldGesture", QString::number(QTapAndHoldGesture::timeout()));
  QGesture g; val("C.QGesture", QString("type=%1 state=%2").arg(g.gestureType()).arg(g.state()));
  QGestureEvent ge({&pan, &pinch}); val("C.QGestureEvent", QString("n=%1 pan=%2").arg(ge.gestures().size()).arg(ge.gesture(Qt::PanGesture) != nullptr));
  QScrollArea area; auto *big = new QWidget; big->resize(1000, 1000); area.setWidget(big); area.resize(100, 100); area.show(); QTest::qWaitForWindowExposed(&area);
  QScroller *sc = QScroller::scroller(area.viewport()); QScroller::grabGesture(area.viewport(), QScroller::LeftMouseButtonGesture); sc->scrollTo(QPointF(0, 200), 100); QTest::qWait(500);
  val("C.QScroller", QString("y=%1 state=%2").arg(area.verticalScrollBar()->value()).arg(int(sc->state())));
}
static void rest() {
  val("C.QApplication", QString("style=%1 platformname=%2 windows=%3 dbl=%4 drag=%5 wheel=%6").arg(QApplication::style()->name(), QGuiApplication::platformName()).arg(QApplication::topLevelWidgets().size() >= 0).arg(QApplication::doubleClickInterval()).arg(QApplication::startDragDistance()).arg(QApplication::wheelScrollLines()));
  QWidget w; QRadioButton a(&w), b(&w); QButtonGroup g; g.addButton(&a, 1); g.addButton(&b, 2); int got = 0; QObject::connect(&g, &QButtonGroup::idClicked, [&](int i) { got = got * 10 + i; }); a.click(); b.click(); val("C.QButtonGroup", QString("%1 checked=%2 a=%3").arg(got).arg(g.checkedId()).arg(a.isChecked()));
  QCompleter c(QStringList{"alpha", "alps", "beta"}); c.setCompletionPrefix("al"); val("C.QCompleter", QString("n=%1 %2").arg(c.completionCount()).arg(c.currentCompletion()));
  QStandardItemModel m(2, 2); m.setData(m.index(0, 0), "r0"); m.setData(m.index(1, 0), "r1"); QLineEdit e; QDataWidgetMapper dm; dm.setModel(&m); dm.addMapping(&e, 0); dm.toFirst(); const QString first = e.text(); dm.toNext(); e.setText("changed"); dm.submit(); val("C.QDataWidgetMapper", first + " " + m.index(1, 0).data().toString());
  QFileIconProvider ip; QDir().mkpath("/tmp/ip"); val("C.QFileIconProvider", QString("dir=%1 file=%2 type=%3").arg(ip.icon(QFileIconProvider::Folder).isNull()).arg(ip.icon(QFileInfo("/tmp/ip")).isNull()).arg(ip.type(QFileInfo("/tmp/ip")))); 
  QSystemTrayIcon tray; val("C.QSystemTrayIcon", QString("available=%1 messages=%2").arg(QSystemTrayIcon::isSystemTrayAvailable()).arg(QSystemTrayIcon::supportsMessages())); tray.show(); tray.showMessage("t", "m"); val("C.QSystemTrayIcon", QString("visible=%1").arg(tray.isVisible()));
  QMenu menu; auto *wa = new QWidgetAction(&menu); auto *slider = new QSlider; wa->setDefaultWidget(slider); menu.addAction(wa); menu.popup(QPoint(0, 0)); QTest::qWait(100); val("C.QWidgetAction", QString("shown=%1").arg(slider->isVisible())); menu.close();
  QPushButton pb("&Accessible"); QAccessible::setActive(true); QAccessibleInterface *ai = QAccessible::queryAccessibleInterface(&pb); val("C.QAccessibleWidget", ai ? ai->text(QAccessible::Name) + " role=" + QString::number(ai->role()) : "none");
  { QWidget tw; tw.setAttribute(Qt::WA_AcceptTouchEvents); tw.resize(50, 50); tw.show(); QTest::qWaitForWindowExposed(&tw); struct F : QObject { int n = 0; bool eventFilter(QObject *, QEvent *ev) override { if (ev->type() >= QEvent::TouchBegin && ev->type() <= QEvent::TouchEnd) n++; return false; } } f; tw.installEventFilter(&f); auto *dev = QTest::createTouchDevice(); QTest::touchEvent(&tw, dev).press(0, {10, 10}, &tw); QTest::touchEvent(&tw, dev).move(0, {20, 20}, &tw); QTest::touchEvent(&tw, dev).release(0, {20, 20}, &tw); val("C.QTouchEventWidgetSequence", QString("events=%1").arg(f.n)); }
  { QTextDocument doc; auto *pl = new QPlainTextDocumentLayout(&doc); doc.setDocumentLayout(pl); doc.setPlainText("a\nb\nc"); pl->ensureBlockLayout(doc.firstBlock()); val("C.QPlainTextDocumentLayout", QString("h=%1 blocks=%2").arg(pl->documentSize().height()).arg(doc.blockCount())); }
}

int main(int argc, char **argv) {
  QApplication app(argc, argv);
  app.setStyle("Fusion");
  app.setFont(QFont("DejaVu Sans", 9));
  const QStringList parts = app.arguments().mid(1);
  const std::pair<const char *, void (*)()> all[] = {{"items", items}, {"sceneevents", sceneEvents}, {"layouts", layouts}, {"styles", styles}, {"delegates", delegates}, {"gestures", gestures}, {"rest", rest}};
  for (auto &[name, fn] : all)
    if (parts.isEmpty() || parts.contains(name)) { say(QByteArray("part ") + name); fn(); }
  say("probe-done");
  return 0;
}
