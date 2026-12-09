import { Config } from "@remotion/cli/config";

// one heavy job at a time on a 14 GB machine shared by several sessions
Config.setEntryPoint("src/index.ts");
Config.setConcurrency(2);
Config.setVideoImageFormat("jpeg");
Config.setChromiumOpenGlRenderer("angle");
