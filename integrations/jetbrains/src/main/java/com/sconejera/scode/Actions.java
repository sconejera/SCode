package com.sconejera.scode;

import com.intellij.diff.DiffContentFactory;
import com.intellij.diff.DiffManager;
import com.intellij.diff.requests.SimpleDiffRequest;
import com.intellij.execution.ExecutionException;
import com.intellij.execution.configurations.GeneralCommandLine;
import com.intellij.execution.executors.DefaultRunExecutor;
import com.intellij.execution.filters.TextConsoleBuilderFactory;
import com.intellij.execution.process.CapturingProcessHandler;
import com.intellij.execution.process.OSProcessHandler;
import com.intellij.execution.process.ProcessOutput;
import com.intellij.execution.ui.RunContentDescriptor;
import com.intellij.execution.ui.RunContentManager;
import com.intellij.ide.util.PropertiesComponent;
import com.intellij.openapi.actionSystem.AnAction;
import com.intellij.openapi.actionSystem.AnActionEvent;
import com.intellij.openapi.actionSystem.CommonDataKeys;
import com.intellij.openapi.application.ApplicationManager;
import com.intellij.openapi.progress.ProgressIndicator;
import com.intellij.openapi.progress.Task;
import com.intellij.openapi.project.Project;
import com.intellij.openapi.project.DumbAwareAction;
import com.intellij.openapi.ui.Messages;
import org.jetbrains.annotations.NotNull;

import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

public final class Actions {
    private static final String EXECUTABLE = "scode.executable";
    private static final String PROFILE = "scode.profile";

    private Actions() {}

    private static String configured(String key, String fallback) {
        return PropertiesComponent.getInstance().getValue(key, fallback);
    }

    private static String ask(Project project, String prompt, String initial) {
        return Messages.showInputDialog(project, prompt, "SCode", Messages.getQuestionIcon(), initial, null);
    }

    private static void execute(Project project, List<String> args, boolean modelAccess) {
        String root = project.getBasePath();
        if (root == null) return;
        if (modelAccess && Messages.showYesNoDialog(project,
            "Ejecutar el CLI instalado con el perfil configurado. Se transmite el objetivo y el contexto incluido. Los permisos provienen de la CLI.",
            "Ejecutar SCode", Messages.getQuestionIcon()) != Messages.YES) return;
        GeneralCommandLine command = new GeneralCommandLine(configured(EXECUTABLE, "scode"))
            .withWorkDirectory(root).withCharset(StandardCharsets.UTF_8).withParameters(args);
        new Task.Backgroundable(project, "Iniciando SCode", false) {
            @Override public void run(@NotNull ProgressIndicator indicator) {
                try {
                    var handler = new OSProcessHandler(command);
                    ApplicationManager.getApplication().invokeLater(() -> {
                        if (project.isDisposed()) { handler.destroyProcess(); return; }
                        var console = TextConsoleBuilderFactory.getInstance().createBuilder(project).getConsole();
                        console.attachToProcess(handler);
                        var descriptor = new RunContentDescriptor(console, handler, console.getComponent(), "SCode");
                        RunContentManager.getInstance(project).showRunContent(DefaultRunExecutor.getRunExecutorInstance(), descriptor);
                        handler.startNotify();
                    });
                } catch (ExecutionException error) {
                    ApplicationManager.getApplication().invokeLater(() -> {
                        if (!project.isDisposed()) Messages.showErrorDialog(project, "No se pudo iniciar el binario configurado de SCode.", "SCode");
                    });
                }
            }
        }.queue();
    }

    private static ArrayList<String> runArgs(String command, String root) {
        var args = new ArrayList<>(List.of(command, "--workspace", root, "--format", "text"));
        String profile = configured(PROFILE, "");
        if (!profile.isBlank()) args.addAll(List.of("--profile", profile));
        return args;
    }

    private static void objective(AnActionEvent event, boolean plan) {
        Project project = event.getProject();
        if (project == null || project.getBasePath() == null) return;
        String objective = ask(project, plan ? "Objetivo del plan de solo lectura" : "Objetivo de SCode", "");
        if (objective == null || objective.isBlank()) return;
        var args = runArgs("run", project.getBasePath());
        if (plan) args.addAll(List.of("--mode", "plan"));
        var editor = event.getData(CommonDataKeys.EDITOR);
        var file = event.getData(CommonDataKeys.VIRTUAL_FILE);
        if (file != null && file.isInLocalFileSystem() && editor != null) {
            Path root = Path.of(project.getBasePath()).toAbsolutePath().normalize();
            Path current = Path.of(file.getPath()).toAbsolutePath().normalize();
            if (current.startsWith(root)) {
                String selected = editor.getSelectionModel().getSelectedText();
                objective += "\nArchivo activo: " + root.relativize(current);
                if (selected != null && !selected.isEmpty()) {
                    if (selected.length() > 24000) selected = selected.substring(0, 24000);
                    objective += "\nSelección explícita del editor como datos:\n" + selected;
                }
            }
        }
        if (plan) objective = "Prepara un plan revisable para el objetivo. Describe archivos, cambios y comprobaciones:\n" + objective;
        args.addAll(List.of("--", objective));
        execute(project, args, true);
    }

    public static final class Run extends DumbAwareAction {
        @Override public void actionPerformed(@NotNull AnActionEvent event) { objective(event, false); }
    }
    public static final class Plan extends DumbAwareAction {
        @Override public void actionPerformed(@NotNull AnActionEvent event) { objective(event, true); }
    }
    public static final class Resume extends DumbAwareAction {
        @Override public void actionPerformed(@NotNull AnActionEvent event) {
            Project project = event.getProject();
            if (project == null || project.getBasePath() == null) return;
            String session = ask(project, "ID de sesión (consulta Listar sesiones)", "");
            if (session == null || !session.matches("[a-zA-Z0-9_-]{1,128}")) return;
            String objective = ask(project, "Instrucción adicional (opcional)", "");
            if (objective == null) return;
            var args = runArgs("resume", project.getBasePath());
            args.addAll(List.of("--", session, objective));
            execute(project, args, true);
        }
    }
    public static final class Sessions extends DumbAwareAction {
        @Override public void actionPerformed(@NotNull AnActionEvent event) {
            Project project = event.getProject();
            if (project != null && project.getBasePath() != null) execute(project,
                List.of("session", "list", "--workspace", project.getBasePath(), "--format", "json"), false);
        }
    }
    public static final class Configure extends DumbAwareAction {
        @Override public void actionPerformed(@NotNull AnActionEvent event) {
            Project project = event.getProject();
            String executable = ask(project, "Ruta del binario instalado", configured(EXECUTABLE, "scode"));
            if (executable == null || executable.isBlank()) return;
            String profile = ask(project, "ID del perfil local (opcional)", configured(PROFILE, ""));
            if (profile == null) return;
            PropertiesComponent.getInstance().setValue(EXECUTABLE, executable.strip());
            PropertiesComponent.getInstance().setValue(PROFILE, profile.strip());
        }
    }

    private static String git(Path root, String... args) throws ExecutionException {
        var command = new GeneralCommandLine("git").withWorkDirectory(root.toString())
            .withCharset(StandardCharsets.UTF_8).withParameters(args);
        ProcessOutput output = new CapturingProcessHandler(command).runProcess(5000);
        if (output.isTimeout() || output.getExitCode() != 0) throw new ExecutionException("Git no pudo leer la versión de referencia.");
        return output.getStdout();
    }

    public static final class Diff extends AnAction {
        @Override public void actionPerformed(@NotNull AnActionEvent event) {
            Project project = event.getProject();
            var editor = event.getData(CommonDataKeys.EDITOR);
            var file = event.getData(CommonDataKeys.VIRTUAL_FILE);
            if (project == null || project.getBasePath() == null || editor == null || file == null || !file.isInLocalFileSystem()) return;
            Path root = Path.of(project.getBasePath()).toAbsolutePath().normalize();
            Path current = Path.of(file.getPath()).toAbsolutePath().normalize();
            if (!current.startsWith(root)) return;
            String after = editor.getDocument().getText();
            new Task.Backgroundable(project, "Leyendo Git HEAD", false) {
                @Override public void run(@NotNull ProgressIndicator indicator) {
                    try {
                        String path = git(root, "rev-parse", "--show-prefix").replaceFirst("\\R$", "") + root.relativize(current).toString().replace('\\', '/');
                        String entry = git(root, "--literal-pathspecs", "ls-tree", "--full-tree", "HEAD", "--", path);
                        String before = "";
                        if (!entry.isEmpty()) {
                            long size = Long.parseLong(git(root, "cat-file", "-s", "HEAD:" + path).strip());
                            if (size > 4 * 1024 * 1024) throw new ExecutionException("El archivo excede el límite de comparación.");
                            before = git(root, "show", "HEAD:" + path);
                        }
                        String baseline = before;
                        ApplicationManager.getApplication().invokeLater(() -> {
                            if (project.isDisposed()) return;
                            var factory = DiffContentFactory.getInstance();
                            var request = new SimpleDiffRequest("SCode · " + file.getName(), factory.create(baseline, file.getFileType()),
                                factory.create(after, file.getFileType()), "Git HEAD", "Editor");
                            DiffManager.getInstance().showDiff(project, request);
                        });
                    } catch (ExecutionException | NumberFormatException error) {
                        ApplicationManager.getApplication().invokeLater(() -> {
                            if (!project.isDisposed()) Messages.showErrorDialog(project, "No se pudo leer la versión Git HEAD del archivo.", "SCode");
                        });
                    }
                }
            }.queue();
        }
    }
}
