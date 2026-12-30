# TripWise — Smart Travel Planner

[Live website](https://dhwanikher.github.io/tripwise/) · [GitHub repository](https://github.com/dhwanikher/tripwise)

TripWise is a single-page travel planner built with HTML, CSS, and vanilla JavaScript. It brings destination search, weather, currency conversion, itineraries, and trip budgeting into one workspace.

## Problem statement

Planning a trip often means switching between weather sites, currency calculators, and spreadsheets. TripWise lets travelers look up a city, check the conditions, estimate costs, and save a day-by-day plan in their browser.

## Completed features

- Search by city name, choose a matching result, and see the region, country, coordinates, time zone, local time, and population when available.
- View current temperature, conditions, wind, humidity, today's precipitation chance, sunrise, sunset, and a seven-day forecast in Celsius.
- Convert a budget between supported currencies and see the reference rate and its date.
- Add, view, edit, and delete activities. Filter by date or category. Activities are grouped by date and sorted by start time.
- Set a trip budget and see daily totals, category totals, planned spending, remaining budget, average spending per trip day, and the percentage used.
- Create, open, rename, edit, or delete saved trips. Reopen the last active trip after a refresh.
- See progress, empty results, validation messages, and retry buttons when a remote request fails.

## Advanced features

- **Destination comparison.** Compare weather, local time, coordinates, seven-day temperature range, and exchange rates from INR.
- **Debounced and cancellable search.** Typing waits 350 ms before sending a request. New input cancels older requests.
- **Overlap detection.** The activity form blocks conflicting times on the same date. An activity can start when another one ends.
- **Multi-city trips.** Select a city and use **Add to trip** to attach it to the active trip.
- **Favorites, dark mode, and duplication.** Bookmark cities, remember the theme, and copy a trip with its itinerary.

## APIs used

| API | How TripWise uses it |
| --- | --- |
| [Open-Meteo Geocoding API](https://open-meteo.com/en/docs/geocoding-api) | Finds matching cities and their coordinates, country, region, time zone, and available population. |
| [Open-Meteo Weather Forecast API](https://open-meteo.com/en/docs) | Returns current conditions and daily forecast data for the selected coordinates. |
| [Frankfurter Currency API v2](https://frankfurter.dev/) | Supplies the latest available reference exchange rate and its date. TripWise multiplies the entered amount by the rate. |

All three APIs are called from the browser and require no API key for this project.

## How to run the project

Open the [deployed website](https://dhwanikher.github.io/tripwise/) or clone the repository and serve its folder with Python 3.

```sh
git clone https://github.com/dhwanikher/tripwise.git
cd tripwise
python3 -m http.server 8000
```

Visit [localhost:8000](http://localhost:8000). Search for **Paris**, select the result in France, then open **Saved trips** to make a plan. The local server lets the browser load the JavaScript modules. There are no package installs or build steps.

## Screenshots

### Desktop overview

![TripWise desktop overview with Paris weather, seven forecast cards, and currency converter](dashboard.jpg)

### Itinerary and budget

![TripWise itinerary with a daily activity list and spending totals](itinerary.jpg)

### Mobile overview

<img src="mobile.jpg" alt="TripWise mobile layout with stacked weather and converter panels" width="390">

## Responsive behaviour

The desktop layout uses a left navigation column and side-by-side dashboard cards. On phones, navigation moves above the workspace, cards stack, and the forecast scrolls sideways within its own row. Activity buttons wrap and the edit dialog fits and scrolls within the viewport.

## DOM manipulation

`app.js` uses `querySelector()` to find existing interface elements and `createElement()` to build search results, forecast cards, comparison metrics, trips, and activities. It uses `textContent` for user and API values and `replaceChildren()` to replace lists after changes. Buttons carry record IDs in `data-id` attributes. Click handlers on the results container or document use `closest()` to act on buttons created later. Section visibility, active navigation, form errors, and loading feedback update without reloading the page.

## Asynchronous JavaScript

`api.js` uses `fetch()` and `await` for each JSON API request. It checks HTTP status and applies a 12-second timeout. City selection starts weather and exchange rate requests independently. Comparison starts both cities' requests together and each section handles its own result, so a failed rate leaves available weather visible. `AbortController` cancels outdated requests. `try/catch/finally` handles failures and clears loading state.

## LocalStorage usage

The `tripwise-v1` key stores a JSON object containing saved trips, their linked destinations and activities, budgets, favorite cities, the theme, and the last active trip ID. The app reads and validates this data at startup, then writes it when trips, favorites, or preferences change. Unreadable records are skipped or reported with an on-screen message. Weather and exchange rates are held in memory and fetched again as needed.

## Validation and error handling

- City queries must contain at least two characters. The search shows different messages for no matches and request failures.
- Conversions require a positive finite amount and two different supported currencies. The button is disabled during a conversion.
- Trips require a name, valid dates in order, a currency, and a positive budget. Existing activities must fit any revised date range.
- Activities require a title, location, category, date within the trip, start and end times in order, and a nonnegative cost. Existing activity time conflicts are displayed in the form.
- API failures show retry controls. A storage write failure shows a warning and preserves the current session's data in memory.

## Known limitations

- Search, weather, and conversion require an internet connection. Forecasts cover the next seven days.
- The converter offers 15 currencies. Automatic currency selection and comparison rates use a matching set of country codes where supported. Reference rates can differ from what a bank or card charges.
- Saved trips are specific to the browser profile and site address. Clearing site data removes them.
- Activities are entered in local wall-clock time and must start and end on the same itinerary date. Costs use the trip's single budget currency.

## Future improvements

- Add itinerary import and export.
- Expand the destination currency mapping and add Fahrenheit display.
- Support overnight activities.
