---
title: "Street safety map and dashboard"
summary: "A public map and dashboard of where people walking and biking have been hurt in Joplin, Missouri, built from state crash records."
order: 1
links:
  - label: "Open the map"
    url: "https://jasonarends.github.io/bike-walk-joplin-map/"
  - label: "Open the dashboard"
    url: "https://jasonarends.github.io/bike-walk-joplin-map/dashboard.html"
  - label: "View the code"
    url: "https://github.com/jasonarends/bike-walk-joplin-map"
image:
  src: "https://raw.githubusercontent.com/jasonarends/bike-walk-joplin-map/20d73a2138d5452cd06763a7a7ad6f5de8a975e7/docs/dashboard.png"
  href: "https://jasonarends.github.io/bike-walk-joplin-map/dashboard.html"
  alt: "Crash dashboard overview with totals for crashes, deaths, and injuries in Joplin"
  caption: "The dashboard overview in December 2026"
  width: 1600
  height: 1000
facts:
  - label: "For"
    text: "Bike Walk Joplin, a safe-streets nonprofit. Jason is a co-founder and board member."
  - label: "Role"
    text: "Jason chose the questions, the data sources, and what to publish. The code was written with Claude Code."
  - label: "Built with"
    text: "JavaScript, Leaflet, Chart.js, Python, GitHub Actions, and a Cloudflare Worker with a D1 database"
  - label: "Since"
    text: "May 2026"
---

Crash reports, bike lanes, and residents' concerns about Joplin's streets were public, but they sat in separate government systems. This project puts them in one place that a resident, a reporter, or a city council member can open without special software.

## What it shows

- **Map:** crashes, bike lanes and trails, schools, and problems that residents have reported. Anyone can add a report, and a person reviews each one before it appears.
- **Dashboard:** when and where crashes happen, who is involved, and how far bicycle crashes are from a bike lane.

As of December 28, 2026, the state's records list 247 pedestrian and bicycle crashes in Joplin since the start of 2017. In those crashes, 24 people were killed and 196 were injured. The dashboard has the current numbers.

## Where the data comes from

| Data | Source |
|---|---|
| Crashes | Missouri State Highway Patrol crash records |
| Bike lanes and trails | City of Joplin mapping department, 2024 inventory |
| Schools | National Center for Education Statistics, 2023–24 |
| Route suggestions and problem reports | Joplin Area Transportation Study Organization (JATSO), and people using the map |

A script fetches the crash, bike lane, and school data twice a week. If a download is incomplete, the script keeps the previous file.

## Getting the numbers right

An audit in December 2026 found mistakes in the dashboard. These corrections changed what it says:

- **A missing county.** Joplin is in two counties, and the dashboard counted only one. The other had 40 more Joplin crashes, with 11 of the 24 deaths.
- **Dropped records.** Crashes without map coordinates were left out of every total. That hid 10 more Joplin crashes and 2 deaths. With both fixes, the Joplin totals went from 197 crashes and 11 deaths to 247 and 24.
- **An unfair comparison.** The dashboard said 92% of crashes were far from bike infrastructure. That included pedestrian crashes, and crashes in towns where no lanes had been mapped. The dashboard now measures only bicycle crashes in Joplin that have a map location: 83 of 97 (86%) were more than 50 meters (about 160 feet) from a mapped lane or trail. The two percentages measure different things, so the change isn't an improvement.
- **A false improvement.** State records of property-damage crashes of all types in Jasper County fall from 2,156 in 2023 to none in 2025. That looks like a change in reporting, not safer streets, and the cause isn't confirmed. The yearly charts now count only crashes with an injury or a death.

## What it can't tell you

- Crashes that nobody reported to police aren't included.
- There's no count of how many people walk or bike, so the map shows where crashes happened, not how risky a street is per person.
- A crash far from a bike lane doesn't prove that a missing lane caused it.

The [methodology page](https://jasonarends.github.io/bike-walk-joplin-map/methodology.html) defines every figure.

## Keeping it working

A daily check opens the live site in a real browser and files a GitHub issue if a map layer, a chart, or the data has a problem. Another check files an issue when a resident's report is waiting for review.

## What's next

The project is planned to grow to more cities, starting with Springfield, Columbia, and Kansas City. The same state records cover all three.
