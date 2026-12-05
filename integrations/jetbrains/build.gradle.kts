plugins {
    java
    id("org.jetbrains.intellij.platform") version "2.6.0"
}

group = "com.sconejera.scode"
version = "0.1.0"

repositories {
    mavenCentral()
    intellijPlatform { defaultRepositories() }
}

dependencies {
    intellijPlatform { intellijIdeaCommunity("2024.3.6") }
}

java {
    toolchain { languageVersion.set(JavaLanguageVersion.of(21)) }
}

intellijPlatform {
    pluginConfiguration {
        ideaVersion { sinceBuild.set("243") }
    }
}
