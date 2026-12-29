import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

/** Reads lines, keeps them in a file of the site's private storage, and says how many there are. */
public class Main {
    public static void main(String[] args) throws IOException {
        Path notes = Path.of("notes.txt");
        System.out.println("Java " + System.getProperty("java.version") + " in the page. Write a line and press Enter; Ctrl+D ends.");
        var in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
        for (String line = in.readLine(); line != null; line = in.readLine()) {
            Files.writeString(notes, line + "\n", StandardCharsets.UTF_8, java.nio.file.StandardOpenOption.CREATE, java.nio.file.StandardOpenOption.APPEND);
            System.out.println("saved: " + line + "  (" + Files.readAllLines(notes).size() + " lines so far)");
        }
        System.out.println("Goodbye.");
    }
}
