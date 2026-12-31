// What a sound server answers a program that asks it to end: pa_context_exit_daemon, and whether it is there afterwards.
#include <pulse/pulseaudio.h>
#include <stdio.h>
static pa_mainloop *loop; static int answered = -1, stat_ok = -1;
static void on_exit_(pa_context *c, int ok, void *u) { answered = ok; }
static void on_info(pa_context *c, const pa_server_info *i, void *u) { stat_ok = i != 0; }
static int wait_for(pa_operation *o) {
  while (o && pa_operation_get_state(o) == PA_OPERATION_RUNNING) if (pa_mainloop_iterate(loop, 1, 0) < 0) break;
  return o ? pa_operation_get_state(o) : -1;
}
int main(void) {
  loop = pa_mainloop_new();
  pa_context *c = pa_context_new(pa_mainloop_get_api(loop), "exit");
  pa_context_connect(c, 0, PA_CONTEXT_NOAUTOSPAWN, 0);
  while (pa_context_get_state(c) != PA_CONTEXT_READY && PA_CONTEXT_IS_GOOD(pa_context_get_state(c))) pa_mainloop_iterate(loop, 1, 0);
  int s = wait_for(pa_context_exit_daemon(c, on_exit_, 0));
  printf("exit_daemon operation %d answer %d context %d error %s\n", s, answered, pa_context_get_state(c), pa_strerror(pa_context_errno(c)));
  s = wait_for(pa_context_get_server_info(c, on_info, 0));
  printf("server_info after: operation %d info %d context %d\n", s, stat_ok, pa_context_get_state(c));
  puts("# done");
}
