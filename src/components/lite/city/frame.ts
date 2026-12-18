"use client";

import { createContext, useContext } from "react";

/** `off`: the plain dashboard. `loading`: the city's layout with a loading mark. `on`: the city is drawn. */
export type CityFrame = "off" | "loading" | "on";
export const FrameContext = createContext<CityFrame>("off");
/** Which of its three states the dashboard's frame is in. */
export const useCityFrame = () => useContext(FrameContext);

/** Where a building is on screen, in pixels of the city's frame: the centre and radius of a circle around it. */
export type Spot = { x: number; y: number; r: number; width: number };
/** Where the building the tour points at is right now, or null when the city isn't drawn or no tour is on. */
export const SpotContext = createContext<Spot | null>(null);
