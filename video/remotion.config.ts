import { Config } from "@remotion/cli/config";

// one heavy job at a time on a 14 GB machine shared by several sessions
Config.setEntryPoint("src/index.ts");
Config.setConcurrency(2);
Config.setVideoImageFormat("jpeg");
// the 3D scenes need software GL in headless Chrome here; angle and the default fail
Config.setChromiumOpenGlRenderer("swangle");
