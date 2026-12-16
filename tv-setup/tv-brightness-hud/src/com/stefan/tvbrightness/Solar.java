package com.stefan.tvbrightness;

import java.time.LocalDate;
import java.time.Instant;
import java.time.ZoneOffset;
import static java.lang.Math.*;

final class Solar {
    final boolean lights;
    final long next;

    private Solar(boolean lights, long next) {
        this.lights = lights;
        this.next = next;
    }

    static Solar at(long now, int offsetMinutes) {
        LocalDate today = Instant.ofEpochMilli(now).atOffset(ZoneOffset.UTC).toLocalDate();
        // NOAA fractional-year approximation. Anchor solar noon to UTC so the
        // Streamer's time zone and daylight saving changes don't shift the lights.
        for (int day = -1; day <= 2; day++) {
            LocalDate date = today.plusDays(day);
            double g = 2 * PI * (date.getDayOfYear() - 1) / date.lengthOfYear();
            double eq = 229.18 * (0.000075 + 0.001868*cos(g) - 0.032077*sin(g)
                - 0.014615*cos(2*g) - 0.040849*sin(2*g));
            double dec = 0.006918 - 0.399912*cos(g) + 0.070257*sin(g)
                - 0.006758*cos(2*g) + 0.000907*sin(2*g) - 0.002697*cos(3*g) + 0.00148*sin(3*g);
            double lat = toRadians(Config.LAT);
            double half = 4 * toDegrees(acos(cos(toRadians(90.833)) / (cos(lat)*cos(dec)) - tan(lat)*tan(dec)));
            double noon = 720 - 4 * Config.LON - eq;
            long start = date.toEpochDay() * 86400000L;
            long rise = start + round(noon - half) * 60000L;
            long set = start + round(noon + half + offsetMinutes) * 60000L;
            if (now < rise) return new Solar(true, rise);
            if (now < set) return new Solar(false, set);
        }
        throw new IllegalStateException("No solar event in range");
    }
}
