/* GLUT: the shapes, the fonts, the menus, the windows and every callback a program may set. */
#include <GL/freeglut.h>
#include <GL/glu.h>
#include "probe.h"

static void view (void) {
  glMatrixMode (GL_PROJECTION), glLoadIdentity (), glOrtho (-2, 2, -2, 2, -4, 4);
  glMatrixMode (GL_MODELVIEW), glLoadIdentity (), glRotatef (30, 1, 1, 0), glColor3f (1, 1, 0);
}
static void shapes (void) {
  view ();
  begin_frame (), glutSolidCube (1.5), picture ("SolidCube"), errors ("SolidCube");
  begin_frame (), glutWireCube (1.5), picture ("WireCube"), errors ("WireCube");
  begin_frame (), glutSolidSphere (1.4, 12, 8), picture ("SolidSphere"), errors ("SolidSphere");
  begin_frame (), glutWireSphere (1.4, 12, 8), picture ("WireSphere"), errors ("WireSphere");
  begin_frame (), glutSolidCone (1.2, 1.6, 12, 4), picture ("SolidCone"), errors ("SolidCone");
  begin_frame (), glutWireCone (1.2, 1.6, 12, 4), picture ("WireCone"), errors ("WireCone");
  begin_frame (), glutSolidTorus (0.4, 1.1, 8, 12), picture ("SolidTorus"), errors ("SolidTorus");
  begin_frame (), glutWireTorus (0.4, 1.1, 8, 12), picture ("WireTorus"), errors ("WireTorus");
  begin_frame (), glutSolidDodecahedron (), picture ("SolidDodecahedron"), errors ("SolidDodecahedron");
  begin_frame (), glutWireDodecahedron (), picture ("WireDodecahedron"), errors ("WireDodecahedron");
  begin_frame (), glutSolidOctahedron (), picture ("SolidOctahedron"), errors ("SolidOctahedron");
  begin_frame (), glutWireOctahedron (), picture ("WireOctahedron"), errors ("WireOctahedron");
  begin_frame (), glutSolidTetrahedron (), picture ("SolidTetrahedron"), errors ("SolidTetrahedron");
  begin_frame (), glutWireTetrahedron (), picture ("WireTetrahedron"), errors ("WireTetrahedron");
  begin_frame (), glutSolidIcosahedron (), picture ("SolidIcosahedron"), errors ("SolidIcosahedron");
  begin_frame (), glutWireIcosahedron (), picture ("WireIcosahedron"), errors ("WireIcosahedron");
  begin_frame (), glutSolidTeapot (1.1), picture ("SolidTeapot"), errors ("SolidTeapot");
  begin_frame (), glutWireTeapot (1.1), picture ("WireTeapot"), errors ("WireTeapot");
  begin_frame (), glutSolidTeacup (1.1), picture ("SolidTeacup"), errors ("SolidTeacup");
  begin_frame (), glutWireTeacup (1.1), picture ("WireTeacup"), errors ("WireTeacup");
  begin_frame (), glutSolidTeaspoon (1.6), picture ("SolidTeaspoon"), errors ("SolidTeaspoon");
  begin_frame (), glutWireTeaspoon (1.6), picture ("WireTeaspoon"), errors ("WireTeaspoon");
  begin_frame (), glutSolidRhombicDodecahedron (), picture ("SolidRhombicDodecahedron"), errors ("SolidRhombicDodecahedron");
  begin_frame (), glutWireRhombicDodecahedron (), picture ("WireRhombicDodecahedron"), errors ("WireRhombicDodecahedron");
  begin_frame (), glutSolidCylinder (0.9, 1.5, 12, 3), picture ("SolidCylinder"), errors ("SolidCylinder");
  begin_frame (), glutWireCylinder (0.9, 1.5, 12, 3), picture ("WireCylinder"), errors ("WireCylinder");
  GLdouble at[3] = { 0, 0, 0 };
  begin_frame (), glutSolidSierpinskiSponge (2, at, 1.5), picture ("SolidSponge");
  begin_frame (), glutWireSierpinskiSponge (2, at, 1.5), picture ("WireSponge");
  errors ("shapes");
}
static void fonts (void) {
  static void *bitmap[] = { GLUT_BITMAP_9_BY_15, GLUT_BITMAP_8_BY_13, GLUT_BITMAP_TIMES_ROMAN_10, GLUT_BITMAP_TIMES_ROMAN_24, GLUT_BITMAP_HELVETICA_10, GLUT_BITMAP_HELVETICA_12, GLUT_BITMAP_HELVETICA_18 };
  for (int i = 0; i < 7; i++) VAL ("bitmap %d width %d length %d height %d", i, glutBitmapWidth (bitmap[i], 'W'), glutBitmapLength (bitmap[i], (const unsigned char *) "Hello"), glutBitmapHeight (bitmap[i]));
  begin_frame (), glColor3f (1, 1, 1), glRasterPos2f (-.9f, 0), glutBitmapCharacter (GLUT_BITMAP_HELVETICA_18, 'A'), glutBitmapString (GLUT_BITMAP_8_BY_13, (const unsigned char *) "bc"), picture ("bitmap");
  static void *stroke[] = { GLUT_STROKE_ROMAN, GLUT_STROKE_MONO_ROMAN };
  for (int i = 0; i < 2; i++) VAL ("stroke %d width %d length %d widthf %.1f lengthf %.1f height %.1f", i, glutStrokeWidth (stroke[i], 'W'), glutStrokeLength (stroke[i], (const unsigned char *) "Hi"), glutStrokeWidthf (stroke[i], 'W'), glutStrokeLengthf (stroke[i], (const unsigned char *) "Hi"), glutStrokeHeight (stroke[i]));
  begin_frame (), glLoadIdentity (), glTranslatef (-.9f, -.3f, 0), glScalef (.006f, .006f, 1), glutStrokeCharacter (GLUT_STROKE_ROMAN, 'R'), glutStrokeString (GLUT_STROKE_ROMAN, (const unsigned char *) "st"), picture ("stroke");
  errors ("fonts");
}
static void menu_pick (int v) { (void) v; }
static void menus (void) {
  int sub = glutCreateMenu (menu_pick);
  glutAddMenuEntry ("one", 1);
  int top = glutCreateMenu (menu_pick);
  VAL ("menus %d %d current %d", sub > 0, top > sub, glutGetMenu () == top);
  glutAddMenuEntry ("a", 1), glutAddMenuEntry ("b", 2), glutAddSubMenu ("more", sub);
  VAL ("items %d", glutGet (GLUT_MENU_NUM_ITEMS));
  glutChangeToMenuEntry (2, "B", 3), glutChangeToSubMenu (1, "was a", sub), glutRemoveMenuItem (3);
  VAL ("items %d", glutGet (GLUT_MENU_NUM_ITEMS));
  glutAttachMenu (GLUT_RIGHT_BUTTON), glutDetachMenu (GLUT_RIGHT_BUTTON);
  int data = 5;
  glutSetMenuData (&data), VAL ("menudata %d", glutGetMenuData () == &data);
  glutSetMenuFont (top, GLUT_BITMAP_HELVETICA_10);
  glutSetMenu (sub), VAL ("set %d", glutGetMenu () == sub);
  glutMenuDestroyFunc (NULL), glutMenuStateFunc (NULL), glutMenuStatusFunc (NULL);
  glutDestroyMenu (top), glutDestroyMenu (sub), VAL ("after destroy %d", glutGetMenu ());
  errors ("menus");
}
static void nothing (void) {}
static void k1 (unsigned char k, int x, int y) { (void) k, (void) x, (void) y; }
static void i2 (int a, int b) { (void) a, (void) b; }
static void i3 (int a, int b, int c) { (void) a, (void) b, (void) c; }
static void i4 (int a, int b, int c, int d) { (void) a, (void) b, (void) c, (void) d; }
static void i1 (int a) { (void) a; }
static void ui (unsigned a, int b, int c, int d) { (void) a, (void) b, (void) c, (void) d; }
static void callbacks (void) {
  glutKeyboardUpFunc (k1);
  glutSpecialUpFunc (i3);
  glutSpecialFunc (i3);
  glutMotionFunc (i2);
  glutPassiveMotionFunc (i2);
  glutEntryFunc (i1);
  glutVisibilityFunc (i1);
  glutWindowStatusFunc (i1);
  glutMouseWheelFunc (i4);
  glutMultiEntryFunc (i2);
  glutMultiButtonFunc ((void (*) (int, int, int, int, int)) nothing);
  glutMultiMotionFunc (i3);
  glutMultiPassiveFunc (i3);
  glutPositionFunc (i2);
  glutCloseFunc (nothing);
  glutAppStatusFunc (i1);
  glutButtonBoxFunc (i2);
  glutDialsFunc (i2);
  glutTabletButtonFunc (i4);
  glutTabletMotionFunc (i2);
  glutSpaceballButtonFunc (i2);
  glutSpaceballMotionFunc (i3);
  glutSpaceballRotateFunc (i3);
  glutOverlayDisplayFunc (nothing);
  glutWMCloseFunc (nothing), glutJoystickFunc (ui, 100);
  glutKeyboardUpFunc (NULL), glutSpecialFunc (NULL), glutEntryFunc (NULL);
  VAL ("callbacks set 1");
  errors ("callbacks");
}
static void state (void) {
  VAL ("size %d %d depth %d rgba %d double %d", glutGet (GLUT_WINDOW_WIDTH), glutGet (GLUT_WINDOW_HEIGHT), glutGet (GLUT_WINDOW_DEPTH_SIZE) > 0, glutGet (GLUT_WINDOW_RGBA), glutGet (GLUT_WINDOW_DOUBLEBUFFER));
  VAL ("screen %d init %d %d elapsed %d", glutGet (GLUT_SCREEN_WIDTH) > 0, glutGet (GLUT_INIT_WINDOW_WIDTH), glutGet (GLUT_INIT_DISPLAY_MODE), glutGet (GLUT_ELAPSED_TIME) >= 0);
  VAL ("devices keyboard %d mouse %d buttons %d joystick %d spaceball %d repeat %d", glutDeviceGet (GLUT_HAS_KEYBOARD), glutDeviceGet (GLUT_HAS_MOUSE), glutDeviceGet (GLUT_NUM_MOUSE_BUTTONS) > 0, glutDeviceGet (GLUT_HAS_JOYSTICK), glutDeviceGet (GLUT_HAS_SPACEBALL), glutDeviceGet (GLUT_DEVICE_KEY_REPEAT));
  VAL ("layer overlay %d normal damaged %d", glutLayerGet (GLUT_OVERLAY_POSSIBLE), glutLayerGet (GLUT_NORMAL_DAMAGED));
  VAL ("modifiers %d", glutGet (GLUT_INIT_STATE));
  VAL ("extension %d %d", glutExtensionSupported ("GL_ARB_multitexture"), glutExtensionSupported ("GL_nothing_like_it"));
  VAL ("proc %d %d %d", glutGetProcAddress ("glBindBuffer") != NULL, glutGetProcAddress ("glutSolidCube") != NULL, glutGetProcAddress ("glNothing") != NULL);
  int sizes = -1; int *values = glutGetModeValues (GLUT_AUX, &sizes); (void) values; VAL ("mode values %d", sizes);
  glutInitContextVersion (2, 1), glutInitContextFlags (0), glutInitContextProfile (0), glutInitDisplayString ("rgb double");
  glutSetOption (GLUT_ACTION_ON_WINDOW_CLOSE, GLUT_ACTION_GLUTMAINLOOP_RETURNS), VAL ("option %d", glutGet (GLUT_ACTION_ON_WINDOW_CLOSE));
  glutReportErrors ();
  glutIgnoreKeyRepeat (1), glutSetKeyRepeat (GLUT_KEY_REPEAT_DEFAULT), glutForceJoystickFunc ();

  errors ("state");
}
static void stubs (void) {
  VAL ("video %d game mode %d string %d", glutVideoResizeGet (GLUT_VIDEO_RESIZE_POSSIBLE), glutGameModeGet (GLUT_GAME_MODE_POSSIBLE) >= 0, (glutGameModeString ("640x480:32"), 1));
  glutSetupVideoResizing (), glutVideoResize (0, 0, 8, 8), glutVideoPan (0, 0, 8, 8), glutStopVideoResizing ();
  glutEstablishOverlay (), glutShowOverlay (), glutHideOverlay (), glutPostOverlayRedisplay (), glutPostWindowOverlayRedisplay (glutGetWindow ()), glutUseLayer (GLUT_NORMAL), glutRemoveOverlay ();
  VAL ("colour %.0f", glutGetColor (0, GLUT_RED)); glutSetColor (0, 1, 0, 0), glutCopyColormap (glutGetWindow ());
  float f[8] = { 0 };
  VAL ("joystick axes %d buttons %d broken %d", glutJoystickGetNumAxes (0), glutJoystickGetNumButtons (0), glutJoystickNotWorking (0));
  VAL ("dead %.1f sat %.1f", glutJoystickGetDeadBand (0, 0), glutJoystickGetSaturation (0, 0));
  glutJoystickGetMinRange (0, f), glutJoystickGetMaxRange (0, f), glutJoystickGetCenter (0, f);
  glutJoystickSetDeadBand (0, 0, .1f), glutJoystickSetSaturation (0, 0, .9f), glutJoystickSetMinRange (0, f), glutJoystickSetMaxRange (0, f), glutJoystickSetCenter (0, f);
  glutSetVertexAttribCoord3 (0), glutSetVertexAttribNormal (1), glutSetVertexAttribTexCoord2 (2);
  errors ("stubs");
}
static int ticks, idles, shows, reshaped_w, reshaped_h, sub_shows;
static void timer (int v) { ticks += v; }
static void idle (void) { idles++; }
static void shown (void) { shows++, glClear (GL_COLOR_BUFFER_BIT), glutSwapBuffers (); }
static void reshaped (int w, int h) { reshaped_w = w, reshaped_h = h, glViewport (0, 0, w, h); }
static void sub_shown (void) { sub_shows++, glClear (GL_COLOR_BUFFER_BIT), glutSwapBuffers (); }

/* Events for a while, without waiting on any that never comes. */
static void spin (int ms) {
  for (int end = glutGet (GLUT_ELAPSED_TIME) + ms; glutGet (GLUT_ELAPSED_TIME) < end; ) glutMainLoopEvent ();
}

static void windows (void) {
  int main_window = glutGetWindow ();
  glutDisplayFunc (shown), glutReshapeFunc (reshaped), glutIdleFunc (idle), glutTimerFunc (20, timer, 3);
  glutPostRedisplay (), spin (300);
  VAL ("shown %d idle %d timer %d", shows > 0, idles > 0, ticks);
  glutIdleFunc (NULL);
  glutReshapeWindow (48, 40), spin (300);
  VAL ("reshaped %d %d", reshaped_w, reshaped_h);
  VAL ("viewport follows %d %d", glutGet (GLUT_WINDOW_WIDTH), glutGet (GLUT_WINDOW_HEIGHT));
  int sub = glutCreateSubWindow (main_window, 2, 2, 16, 16);
  glutDisplayFunc (sub_shown);
  VAL ("sub %d current %d parent %d", sub > main_window, glutGetWindow () == sub, glutGet (GLUT_WINDOW_PARENT) == main_window);
  spin (300);
  VAL ("sub shown %d children %d", sub_shows > 0, (glutSetWindow (main_window), glutGet (GLUT_WINDOW_NUM_CHILDREN)));
  glutSetWindow (sub);
  int data = 3;
  glutSetWindowData (&data), VAL ("window data %d", glutGetWindowData () == &data);
  glutPositionWindow (4, 6), glutPushWindow (), glutPopWindow (), glutHideWindow (), spin (100), glutShowWindow (), spin (100);
  glutPostWindowRedisplay (sub);
  glutSetCursor (GLUT_CURSOR_CROSSHAIR), glutWarpPointer (1, 1);
  VAL ("cursor %d", glutGet (GLUT_WINDOW_CURSOR));
  glutDestroyWindow (sub), glutSetWindow (main_window);
  VAL ("after %d", glutGet (GLUT_WINDOW_NUM_CHILDREN));
  glutSetWindowTitle ("probe"), glutSetIconTitle ("probe");
  glutFullScreen (), spin (200);
  glutLeaveFullScreen (), spin (200);
  glutFullScreenToggle (), spin (200), glutFullScreenToggle (), spin (200);
  glutIconifyWindow (), spin (100), glutShowWindow (), spin (100);
  VAL ("windows done 1");
  errors ("windows");
}

static void game_mode (void) {
  int id = glutEnterGameMode ();
  VAL ("game window %d", id > 0);
  spin (200);
  VAL ("active %d", glutGameModeGet (GLUT_GAME_MODE_ACTIVE));
  glutLeaveGameMode (), spin (100);
  errors ("game");
}

static void leave (void) { glutLeaveMainLoop (); }

int main (int argc, char **argv) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  glutInit (&argc, argv);
  glutInitDisplayMode (GLUT_RGBA | GLUT_DOUBLE | GLUT_DEPTH);
  glutInitWindowSize (32, 32), glutInitWindowPosition (0, 0);
  int window = glutCreateWindow ("probe");
  glutSetOption (GLUT_ACTION_ON_WINDOW_CLOSE, GLUT_ACTION_GLUTMAINLOOP_RETURNS);
  static const struct probe_case list[] = { { "state", state }, { "shapes", shapes }, { "fonts", fonts }, { "menus", menus }, { "callbacks", callbacks }, { "stubs", stubs }, { "windows", windows }, { "game_mode", game_mode } };
  for (int i = 0; i < 8; i++) {
    printf ("CASE %s\n", list[i].name);
    glEnable (GL_DEPTH_TEST);
    glMatrixMode (GL_PROJECTION), glLoadIdentity (), glMatrixMode (GL_MODELVIEW), glLoadIdentity ();
    list[i].run ();
    glutSetWindow (window);
  }
  printf ("CASE loop\n");
  glutDisplayFunc (shown), glutTimerFunc (100, (void (*) (int)) leave, 0);
  glutMainLoop ();
  VAL ("returned 1");
  glutDestroyWindow (window);
  printf ("done\n");
  glutExit ();
  return 0;
}
