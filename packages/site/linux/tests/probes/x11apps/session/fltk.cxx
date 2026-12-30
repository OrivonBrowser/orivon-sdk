// fltk.cxx: an FLTK window used as a person uses one; every callback says what it saw, the same line on Linux.
#include <FL/Fl.H>
#include <FL/Fl_Double_Window.H>
#include <FL/Fl_Menu_Bar.H>
#include <FL/Fl_Input.H>
#include <FL/Fl_Button.H>
#include <FL/Fl_Hold_Browser.H>
#include <FL/Fl_Text_Editor.H>
#include <FL/Fl_File_Chooser.H>
#include <FL/fl_ask.H>
#include <cstdio>
static Fl_Input *in;
static Fl_Text_Editor *ed;
static Fl_Text_Buffer text;
static void say (const char *what, const char *v) { printf("%s=%s\n", what, v ? v : "(null)"); fflush(stdout); }
static void menu (Fl_Widget *w, void *) { say("menu", ((Fl_Menu_Bar *) w)->mvalue()->label()); }
static void quit (Fl_Widget *, void *) { say("quit", "yes"); exit(0); }
static void typed (Fl_Widget *, void *) { say("input", in->value()); }
static void ask (Fl_Widget *, void *) { say("ask", fl_choice("Keep it?", "No", "Yes", 0) ? "yes" : "no"); }
static void name (Fl_Widget *, void *) { say("name", fl_input("Your name?", "nobody")); }
static void file (Fl_Widget *, void *) { say("file", fl_file_chooser("Open", "*", "/tmp/", 0)); }
static void changed (int, int, int, int, const char *, void *) { char *t = text.text(); say("editor", t); free(t); }
static void row (Fl_Widget *w, void *) { Fl_Hold_Browser *b = (Fl_Hold_Browser *) w; say("row", b->value() ? b->text(b->value()) : ""); }
int main (int argc, char **argv) {
  Fl_Double_Window win(800, 600, "fltk probe");
  Fl_Menu_Bar bar(0, 0, 800, 30);
  bar.add("File/New", 0, menu); bar.add("File/More/Deep", 0, menu); bar.add("File/Quit", FL_CTRL + 'q', quit); bar.add("Edit/Copy", 0, menu);
  Fl_Input i(80, 50, 300, 30, "Name:"); in = &i; i.when(FL_WHEN_ENTER_KEY); i.callback(typed);
  Fl_Button a(420, 50, 100, 30, "Choose"); a.callback(ask);
  Fl_Button n(540, 50, 100, 30, "Ask name"); n.callback(name);
  Fl_Button f(660, 50, 100, 30, "Open"); f.callback(file);
  Fl_Hold_Browser b(40, 120, 200, 200); for (int k = 1; k <= 60; k++) { char s[16]; snprintf(s, sizeof s, "line %d", k); b.add(s); } b.callback(row);
  Fl_Text_Editor e(280, 120, 480, 440); ed = &e; e.buffer(&text); text.add_modify_callback(changed, 0);
  win.callback(quit); win.resizable(e); win.end(); win.show(argc, argv);
  say("ready", "yes");
  return Fl::run();
}
