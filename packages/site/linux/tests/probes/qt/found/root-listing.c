// "/" must list the folder a program runs in (/orivon/app): a file dialog that completes "/" finds it through its path and
// then has one name more than the listing gave. Prints "ok root" or "not ok root <names>".
#include <dirent.h>
#include <stdio.h>
#include <string.h>

int main(void)
{
    char names[4096] = "";
    int found = 0;
    DIR *root = opendir("/");
    if (!root)
        return 2;
    for (struct dirent *e; (e = readdir(root));) {
        found |= strcmp(e->d_name, "orivon") == 0;
        snprintf(names + strlen(names), sizeof names - strlen(names), " %s", e->d_name);
    }
    closedir(root);
    printf(found ? "ok root\n" : "not ok root%s\n", names);
    return 0;
}
