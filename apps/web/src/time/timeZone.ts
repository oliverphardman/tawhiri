const MINUTE = 60_000;

type Parts = Partial<Record<Intl.DateTimeFormatPartTypes, string>>;

export function isTimeZone(name: string): boolean {
	try {
		new Intl.DateTimeFormat("en-GB", { timeZone: name });
		return true;
	} catch {
		return false;
	}
}

export function deviceTimeZone(): string {
	return new Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** Shows and reads times in whichever zone is chosen at the moment. */
export class TimeZone {
	private readonly formats = new Map<string, Intl.DateTimeFormat>();

	constructor(private readonly name: () => string) {}

	/** For example, "9 Dec, 23:59". */
	format(instant: Date): string {
		const { day, month, hour, minute } = this.parts(instant, "short");
		return `${day} ${month}, ${hour}:${minute}`;
	}

	abbreviation(instant: Date): string {
		const name = this.parts(instant, "short").timeZoneName ?? "";
		// Some browsers write GMT as "GMT+0".
		return name === "GMT+0" ? "GMT" : name;
	}

	/** The values of date and time inputs showing the instant. */
	wallClock(instant: Date): { date: string; time: string } {
		const { year, month, day, hour, minute } = this.parts(instant, "2-digit");
		return {
			date: `${year}-${month}-${day?.padStart(2, "0")}`,
			time: `${hour}:${minute}`,
		};
	}

	/** The instant date and time inputs describe, invalid if they are incomplete. */
	instant(date: string, time: string): Date {
		const wall = Date.parse(`${date}T${time}Z`);
		if (Number.isNaN(wall)) {
			return new Date(Number.NaN);
		}
		// The offset is looked up again in case the first guess crossed a clock change.
		return new Date(wall - this.offset(wall - this.offset(wall)));
	}

	private offset(time: number): number {
		const { date, time: clock } = this.wallClock(new Date(time));
		return Date.parse(`${date}T${clock}Z`) - Math.floor(time / MINUTE) * MINUTE;
	}

	private parts(instant: Date, month: "short" | "2-digit"): Parts {
		const timeZone = this.name();
		const key = `${timeZone} ${month}`;
		let format = this.formats.get(key);
		if (!format) {
			format = new Intl.DateTimeFormat("en-GB", {
				timeZone,
				year: "numeric",
				month,
				day: "numeric",
				hour: "2-digit",
				minute: "2-digit",
				hourCycle: "h23",
				timeZoneName: "short",
			});
			this.formats.set(key, format);
		}
		return Object.fromEntries(
			format.formatToParts(instant).map(({ type, value }) => [type, value]),
		);
	}
}
