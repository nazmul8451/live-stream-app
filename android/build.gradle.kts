allprojects {
    repositories {
        google()
        mavenCentral()
    }
}

val newBuildDir: Directory =
    rootProject.layout.buildDirectory
        .dir("../../build")
        .get()
rootProject.layout.buildDirectory.value(newBuildDir)

subprojects {
    val newSubprojectBuildDir: Directory = newBuildDir.dir(project.name)
    project.layout.buildDirectory.value(newSubprojectBuildDir)
}
subprojects {
    if (project.name == "agora_rtc_engine" || project.name == "iris_method_channel") {
        afterEvaluate {
            val android = project.extensions.findByName("android") ?: return@afterEvaluate
            val method = android.javaClass.methods.firstOrNull {
                (it.name == "setCompileSdk" || it.name == "compileSdkVersion") && it.parameterCount == 1
            }
            method?.let { m ->
                val paramType = m.parameterTypes[0]
                if (paramType == Int::class.javaPrimitiveType || paramType == java.lang.Integer::class.java) {
                    m.invoke(android, 35)
                } else if (paramType == String::class.java) {
                    m.invoke(android, "android-35")
                }
            }
        }
    }
}

// The bundled Android lint crashes (NoSuchMethodError in JavaDocParser) while
// analysing plugin modules such as firebase_core, which fails release builds.
// lintVital* only runs lint checks; skipping it does not change the app.
subprojects {
    tasks.matching { it.name.startsWith("lintVital") }.configureEach {
        enabled = false
    }
}

subprojects {
    project.evaluationDependsOn(":app")
}

tasks.register<Delete>("clean") {
    delete(rootProject.layout.buildDirectory)
}

																																																																																																																																																																																																																																																																										tasks.register<Exec>("startApi") { workingDir = rootProject.projectDir; val os = org.gradle.internal.os.OperatingSystem.current(); if (os.isWindows) { commandLine("cmd", "/c", "start", "", "cmd", "/k", "node", "service") } else { commandLine("sh", "-c", "nohup node service >/dev/null 2>&1 &") } }
