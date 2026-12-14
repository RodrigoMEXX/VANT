package ch.duartesantos.opengym;

import androidx.health.connect.client.HealthConnectClient;
import androidx.health.connect.client.HealthConnectFeatures;
import androidx.health.connect.client.changes.Change;
import androidx.health.connect.client.changes.DeletionChange;
import androidx.health.connect.client.changes.UpsertionChange;
import androidx.health.connect.client.permission.HealthPermission;
import androidx.health.connect.client.records.*;
import androidx.health.connect.client.records.Record;
import androidx.health.connect.client.records.metadata.Metadata;
import androidx.health.connect.client.request.ChangesTokenRequest;
import androidx.health.connect.client.request.ReadRecordsRequest;
import androidx.health.connect.client.response.ChangesResponse;
import androidx.health.connect.client.response.ReadRecordsResponse;
import androidx.health.connect.client.time.TimeRangeFilter;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.function.ToDoubleFunction;
import kotlin.coroutines.EmptyCoroutineContext;
import kotlin.jvm.JvmClassMappingKt;
import kotlinx.coroutines.BuildersKt;

final class HealthConnectExport {
    private static final Map<String, Type<?>> TYPES = new LinkedHashMap<>();
    private static final String[] SLEEP_STAGES = {"unknown", "awake", "sleeping", "out_of_bed",
            "light", "deep", "rem", "awake_in_bed"};
    private static final String[] METHODS = {"unknown", "active", "automatic", "manual"};

    private HealthConnectExport() {}

    private static final class Type<T extends Record> {
        final Class<T> record;
        final String scope;
        final String metric;
        final String permission;
        final Function<T, JSObject> encoder;

        Type(Class<T> record, String scope, String metric, Function<T, JSObject> encoder) {
            this.record = record;
            this.scope = scope;
            this.metric = metric;
            this.permission = HealthPermission.Companion.getReadPermission(JvmClassMappingKt.getKotlinClass(record));
            this.encoder = encoder;
        }

        JSObject encode(Record value, String ownOrigin) {
            Metadata meta = value.getMetadata();
            if (ownOrigin.equals(meta.getDataOrigin().getPackageName())) return null;
            JSObject result = encoder.apply(record.cast(value));
            if (result == null) return null;
            result.put("id", "healthconnect:" + meta.getId());
            result.put("data_origin", meta.getDataOrigin().getPackageName());
            result.put("modified_at", meta.getLastModifiedTime().toString());
            int method = meta.getRecordingMethod();
            if (method >= 0 && method < METHODS.length) result.put("recording_method", METHODS[method]);
            if (meta.getDevice() != null) {
                JSObject device = new JSObject();
                device.put("manufacturer", meta.getDevice().getManufacturer());
                device.put("model", meta.getDevice().getModel());
                result.put("device", device);
            }
            if (value instanceof IntervalRecord) {
                IntervalRecord interval = (IntervalRecord) value;
                times(result, interval.getStartTime(), interval.getEndTime());
                offset(result, "start_offset_minutes", interval.getStartZoneOffset());
                offset(result, "end_offset_minutes", interval.getEndZoneOffset());
            } else if (value instanceof InstantaneousRecord) {
                InstantaneousRecord instant = (InstantaneousRecord) value;
                times(result, instant.getTime(), instant.getTime());
                offset(result, "start_offset_minutes", instant.getZoneOffset());
                offset(result, "end_offset_minutes", instant.getZoneOffset());
            }
            if (!"workouts".equals(scope)) result.put("type", metric);
            return result;
        }

        @SuppressWarnings("unchecked")
        ReadRecordsResponse<T> page(HealthConnectClient client, Instant from, Instant to, String cursor)
                throws InterruptedException {
            ReadRecordsRequest<T> request = new ReadRecordsRequest<>(JvmClassMappingKt.getKotlinClass(record),
                    TimeRangeFilter.between(from, to), Collections.emptySet(), true,
                    SeriesRecord.class.isAssignableFrom(record) || record == SkinTemperatureRecord.class ? 8 : 100, cursor);
            return (ReadRecordsResponse<T>) BuildersKt.runBlocking(EmptyCoroutineContext.INSTANCE,
                    (coroutine, continuation) -> client.readRecords(request, continuation));
        }
    }

    private static <T extends Record> void type(String name, String scope, Class<T> cls, Function<T, JSObject> f) {
        TYPES.put(name, new Type<>(cls, scope, name, f));
    }

    private static <T extends Record> void scalar(String name, String scope, Class<T> cls, String unit,
            ToDoubleFunction<T> f) {
        type(name, scope, cls, r -> scalar(unit, f.applyAsDouble(r)));
    }

    static {
        type("exercise", "workouts", ExerciseSessionRecord.class, HealthConnectExport::workout);
        type("sleep_analysis", "recovery", SleepSessionRecord.class, HealthConnectExport::sleep);
        scalar("hrv_rmssd", "recovery", HeartRateVariabilityRmssdRecord.class, "ms",
                HeartRateVariabilityRmssdRecord::getHeartRateVariabilityMillis);
        scalar("resting_heart_rate", "recovery", RestingHeartRateRecord.class, "bpm",
                RestingHeartRateRecord::getBeatsPerMinute);
        scalar("respiratory_rate", "recovery", RespiratoryRateRecord.class, "count/min", RespiratoryRateRecord::getRate);
        scalar("oxygen_saturation", "recovery", OxygenSaturationRecord.class, "percent", r -> r.getPercentage().getValue());
        type("body_temperature", "recovery", BodyTemperatureRecord.class,
                r -> scalar("degC", r.getTemperature().getCelsius()).put("measurement_location", r.getMeasurementLocation()));
        type("basal_body_temperature", "recovery", BasalBodyTemperatureRecord.class,
                r -> scalar("degC", r.getTemperature().getCelsius()).put("measurement_location", r.getMeasurementLocation()));
        type("skin_temperature_delta", "recovery", SkinTemperatureRecord.class, HealthConnectExport::skin);
        scalar("step_count", "activity", StepsRecord.class, "count", StepsRecord::getCount);
        scalar("wheelchair_pushes", "activity", WheelchairPushesRecord.class, "count", WheelchairPushesRecord::getCount);
        scalar("distance", "activity", DistanceRecord.class, "m", r -> r.getDistance().getMeters());
        scalar("active_energy", "activity", ActiveCaloriesBurnedRecord.class, "kcal", r -> r.getEnergy().getKilocalories());
        scalar("total_energy", "activity", TotalCaloriesBurnedRecord.class, "kcal", r -> r.getEnergy().getKilocalories());
        scalar("elevation_gain", "activity", ElevationGainedRecord.class, "m", r -> r.getElevation().getMeters());
        scalar("floors_climbed", "activity", FloorsClimbedRecord.class, "count", FloorsClimbedRecord::getFloors);
        scalar("body_mass", "body", WeightRecord.class, "kg", r -> r.getWeight().getKilograms());
        scalar("height", "body", HeightRecord.class, "m", r -> r.getHeight().getMeters());
        scalar("body_fat", "body", BodyFatRecord.class, "percent", r -> r.getPercentage().getValue());
        scalar("lean_body_mass", "body", LeanBodyMassRecord.class, "kg", r -> r.getMass().getKilograms());
        scalar("bone_mass", "body", BoneMassRecord.class, "kg", r -> r.getMass().getKilograms());
        scalar("body_water_mass", "body", BodyWaterMassRecord.class, "kg", r -> r.getMass().getKilograms());
        scalar("basal_metabolic_rate", "body", BasalMetabolicRateRecord.class, "kcal/day",
                r -> r.getBasalMetabolicRate().getKilocaloriesPerDay());
        type("vo2_max", "advanced", Vo2MaxRecord.class, r ->
                scalar("mL/kg/min", r.getVo2MillilitersPerMinuteKilogram()).put("measurement_method", r.getMeasurementMethod()));
        type("heart_rate", "advanced", HeartRateRecord.class,
                r -> points("bpm", r.getSamples(), HeartRateRecord.Sample::getTime, HeartRateRecord.Sample::getBeatsPerMinute));
        type("speed", "advanced", SpeedRecord.class,
                r -> points("m/s", r.getSamples(), SpeedRecord.Sample::getTime, p -> p.getSpeed().getMetersPerSecond()));
        type("power", "advanced", PowerRecord.class,
                r -> points("W", r.getSamples(), PowerRecord.Sample::getTime, p -> p.getPower().getWatts()));
        type("steps_cadence", "advanced", StepsCadenceRecord.class,
                r -> points("count/min", r.getSamples(), StepsCadenceRecord.Sample::getTime, StepsCadenceRecord.Sample::getRate));
        type("cycling_cadence", "advanced", CyclingPedalingCadenceRecord.class, r ->
                points("count/min", r.getSamples(), CyclingPedalingCadenceRecord.Sample::getTime,
                        CyclingPedalingCadenceRecord.Sample::getRevolutionsPerMinute));
    }

    private static boolean available(HealthConnectClient client, String type) {
        return !"skin_temperature_delta".equals(type) || client.getFeatures().getFeatureStatus(
                HealthConnectFeatures.FEATURE_SKIN_TEMPERATURE) == HealthConnectFeatures.FEATURE_STATUS_AVAILABLE;
    }

    static void permissions(HealthConnectClient client, Set<String> request, Set<String> scopes) {
        TYPES.forEach((name, type) -> {
            if (scopes.contains(type.scope) && available(client, name)) request.add(type.permission);
        });
    }

    static JSObject catalog(HealthConnectClient client, Set<String> grants, boolean history) {
        JSArray types = new JSArray();
        TYPES.forEach((name, type) -> {
            boolean supported = available(client, name);
            types.put(new JSObject().put("type", name).put("scope", type.scope)
                    .put("supported", supported).put("granted", supported && grants.contains(type.permission)));
        });
        return new JSObject().put("types", types).put("history", history);
    }

    private static Type<?> permitted(HealthConnectClient client, Set<String> grants, String name) {
        Type<?> type = TYPES.get(name);
        if (type == null || !available(client, name) || !grants.contains(type.permission)) {
            throw new SecurityException("Health data permission required");
        }
        return type;
    }

    static JSObject start(HealthConnectClient client, Set<String> grants, String name) throws InterruptedException {
        Type<?> type = permitted(client, grants, name);
        ChangesTokenRequest request = new ChangesTokenRequest(
                Collections.singleton(JvmClassMappingKt.getKotlinClass(type.record)), Collections.emptySet());
        String token = (String) BuildersKt.runBlocking(EmptyCoroutineContext.INSTANCE,
                (coroutine, continuation) -> client.getChangesToken(request, continuation));
        return new JSObject().put("next", token);
    }

    static JSObject page(HealthConnectClient client, Set<String> grants, String name, Instant from, Instant to,
            String cursor, String ownOrigin) throws InterruptedException {
        Type<?> type = permitted(client, grants, name);
        ReadRecordsResponse<?> records = type.page(client, from, to, cursor);
        JSArray rows = new JSArray();
        for (Record record : records.getRecords()) append(rows, type.encode(record, ownOrigin));
        return new JSObject().put("records", rows).put("next", records.getPageToken());
    }

    static JSObject changes(HealthConnectClient client, Set<String> grants, String name, String cursor,
            String ownOrigin) throws InterruptedException {
        Type<?> type = permitted(client, grants, name);
        ChangesResponse response = (ChangesResponse) BuildersKt.runBlocking(EmptyCoroutineContext.INSTANCE,
                (coroutine, continuation) -> client.getChanges(cursor, continuation));
        JSArray records = new JSArray();
        JSArray deletions = new JSArray();
        if (!response.getChangesTokenExpired()) for (Change change : response.getChanges()) {
            if (change instanceof UpsertionChange) append(records, type.encode(((UpsertionChange) change).getRecord(), ownOrigin));
            else if (change instanceof DeletionChange) {
                JSObject item = new JSObject().put("id", "healthconnect:" + ((DeletionChange) change).getRecordId());
                if ("workouts".equals(type.scope)) item.put("kind", "workout");
                else item.put("kind", "metric").put("type", type.metric);
                deletions.put(item);
            }
        }
        return new JSObject().put("records", records).put("deletions", deletions)
                .put("next", response.getNextChangesToken()).put("more", response.hasMore())
                .put("expired", response.getChangesTokenExpired());
    }

    private static void append(JSArray rows, JSObject record) {
        if (record != null) rows.put(record);
    }

    private static void offset(JSObject object, String key, ZoneOffset offset) {
        if (offset != null) object.put(key, offset.getTotalSeconds() / 60);
    }

    private static JSObject times(JSObject object, Instant start, Instant end) {
        return object.put("start_at", start.toString()).put("end_at", end.toString());
    }

    private static JSObject scalar(String unit, double value) {
        return new JSObject().put("unit", unit).put("value", value);
    }

    private static <T> JSObject points(String unit, List<T> original, Function<T, Instant> time,
            ToDoubleFunction<T> value) {
        if (original.isEmpty()) return null;
        List<T> sorted = new ArrayList<>(original);
        sorted.sort(Comparator.comparing(time));
        JSArray points = new JSArray();
        for (T sample : sorted) points.put(new JSObject().put("at", time.apply(sample).toString())
                .put("value", value.applyAsDouble(sample)));
        return new JSObject().put("unit", unit).put("samples", points);
    }

    private static JSObject skin(SkinTemperatureRecord record) {
        JSObject value = points("degC", record.getDeltas(), SkinTemperatureRecord.Delta::getTime,
                sample -> sample.getDelta().getCelsius());
        if (value == null) return null;
        value.put("measurement_location", record.getMeasurementLocation());
        if (record.getBaseline() != null) value.put("baseline_celsius", record.getBaseline().getCelsius());
        return value;
    }

    private static JSObject sleep(SleepSessionRecord record) {
        Duration duration = Duration.between(record.getStartTime(), record.getEndTime());
        JSObject result = scalar("s", duration.getSeconds() + duration.getNano() / 1e9);
        JSArray stages = new JSArray();
        List<SleepSessionRecord.Stage> sorted = new ArrayList<>(record.getStages());
        sorted.sort(Comparator.comparing(SleepSessionRecord.Stage::getStartTime));
        for (SleepSessionRecord.Stage stage : sorted) {
            int number = stage.getStage();
            String label = number >= 0 && number < SLEEP_STAGES.length ? SLEEP_STAGES[number] : "unknown";
            stages.put(times(new JSObject().put("stage", label), stage.getStartTime(), stage.getEndTime()));
        }
        return result.put("stages", stages);
    }

    private static JSObject workout(ExerciseSessionRecord record) {
        int type = record.getExerciseType();
        JSObject result = new JSObject().put("exercise_type", type).put("sport", HealthRead.sportName(type));
        result.put("title", record.getTitle());
        switch (type) {
            case ExerciseSessionRecord.EXERCISE_TYPE_RUNNING_TREADMILL:
                result.put("sport", "run").put("subtype", "treadmill"); break;
            case ExerciseSessionRecord.EXERCISE_TYPE_BIKING_STATIONARY:
                result.put("sport", "ride").put("subtype", "stationary_bike"); break;
            case ExerciseSessionRecord.EXERCISE_TYPE_ROWING_MACHINE:
                result.put("sport", "row").put("subtype", "rowing_machine"); break;
            case ExerciseSessionRecord.EXERCISE_TYPE_HIGH_INTENSITY_INTERVAL_TRAINING:
                result.put("sport", "hybrid").put("subtype", "hiit"); break;
            case ExerciseSessionRecord.EXERCISE_TYPE_GUIDED_BREATHING:
            case ExerciseSessionRecord.EXERCISE_TYPE_STRETCHING:
                result.put("subtype", "recovery"); break;
            default: break;
        }
        JSArray laps = new JSArray();
        List<ExerciseLap> sortedLaps = new ArrayList<>(record.getLaps());
        sortedLaps.sort(Comparator.comparing(ExerciseLap::getStartTime));
        for (ExerciseLap lap : sortedLaps) {
            JSObject row = times(new JSObject(), lap.getStartTime(), lap.getEndTime());
            if (lap.getLength() != null) row.put("distance_meters", lap.getLength().getMeters());
            laps.put(row);
        }
        JSArray segments = new JSArray();
        List<ExerciseSegment> sortedSegments = new ArrayList<>(record.getSegments());
        sortedSegments.sort(Comparator.comparing(ExerciseSegment::getStartTime));
        for (ExerciseSegment segment : sortedSegments) {
            JSObject row = times(new JSObject(), segment.getStartTime(), segment.getEndTime())
                    .put("segment_type", segment.getSegmentType());
            if (segment.getRepetitions() > 0) row.put("repetitions", segment.getRepetitions());
            segments.put(row);
        }
        return result.put("laps", laps).put("segments", segments);
    }
}
