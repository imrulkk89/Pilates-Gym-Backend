import { WeekDay } from '@prisma/client';
import { getHoursStrings } from './get-working-hours-string';

// Helper function to create mock opening hours data
const createOpeningHours = (
  weekdaysInfo: Array<{
    week_day: WeekDay;
    is_open: boolean;
    start_time: string;
    end_time: string;
  }>,
) => ({
  id: 'test-id',
  studio_id: 'test-studio-id',
  info: weekdaysInfo,
  created_at: new Date(),
  updated_at: new Date(),
});

// Benchmark scenarios
const scenarios = {
  'All days same hours': createOpeningHours([
    {
      week_day: WeekDay.SUNDAY,
      is_open: true,
      start_time: '9:00 AM',
      end_time: '5:00 PM',
    },
    {
      week_day: WeekDay.MONDAY,
      is_open: true,
      start_time: '9:00 AM',
      end_time: '5:00 PM',
    },
    {
      week_day: WeekDay.TUESDAY,
      is_open: true,
      start_time: '9:00 AM',
      end_time: '5:00 PM',
    },
    {
      week_day: WeekDay.WEDNESDAY,
      is_open: true,
      start_time: '9:00 AM',
      end_time: '5:00 PM',
    },
    {
      week_day: WeekDay.THURSDAY,
      is_open: true,
      start_time: '9:00 AM',
      end_time: '5:00 PM',
    },
    {
      week_day: WeekDay.FRIDAY,
      is_open: true,
      start_time: '9:00 AM',
      end_time: '5:00 PM',
    },
    {
      week_day: WeekDay.SATURDAY,
      is_open: true,
      start_time: '9:00 AM',
      end_time: '5:00 PM',
    },
  ]),

  'Complex mixed schedule': createOpeningHours([
    {
      week_day: WeekDay.SUNDAY,
      is_open: true,
      start_time: '10:00 AM',
      end_time: '2:00 PM',
    },
    {
      week_day: WeekDay.MONDAY,
      is_open: true,
      start_time: '9:00 AM',
      end_time: '5:00 PM',
    },
    {
      week_day: WeekDay.TUESDAY,
      is_open: true,
      start_time: '9:00 AM',
      end_time: '5:00 PM',
    },
    {
      week_day: WeekDay.WEDNESDAY,
      is_open: true,
      start_time: '9:00 AM',
      end_time: '5:00 PM',
    },
    {
      week_day: WeekDay.THURSDAY,
      is_open: true,
      start_time: '8:00 AM',
      end_time: '6:00 PM',
    },
    {
      week_day: WeekDay.FRIDAY,
      is_open: true,
      start_time: '9:00 AM',
      end_time: '5:00 PM',
    },
    {
      week_day: WeekDay.SATURDAY,
      is_open: true,
      start_time: '11:00 AM',
      end_time: '4:00 PM',
    },
  ]),

  'Weekend only': createOpeningHours([
    {
      week_day: WeekDay.SUNDAY,
      is_open: true,
      start_time: '10:00 AM',
      end_time: '4:00 PM',
    },
    {
      week_day: WeekDay.MONDAY,
      is_open: false,
      start_time: '',
      end_time: '',
    },
    {
      week_day: WeekDay.TUESDAY,
      is_open: false,
      start_time: '',
      end_time: '',
    },
    {
      week_day: WeekDay.WEDNESDAY,
      is_open: false,
      start_time: '',
      end_time: '',
    },
    {
      week_day: WeekDay.THURSDAY,
      is_open: false,
      start_time: '',
      end_time: '',
    },
    {
      week_day: WeekDay.FRIDAY,
      is_open: false,
      start_time: '',
      end_time: '',
    },
    {
      week_day: WeekDay.SATURDAY,
      is_open: true,
      start_time: '10:00 AM',
      end_time: '4:00 PM',
    },
  ]),
};

function benchmark(
  name: string,
  fn: () => void,
  iterations: number,
): { avgTime: number; totalTime: number; opsPerSecond: number } {
  // Warm-up
  for (let i = 0; i < 100; i++) {
    fn();
  }

  // Actual benchmark
  const start = performance.now();
  for (let i = 0; i < iterations; i++) {
    fn();
  }
  const end = performance.now();

  const totalTime = end - start;
  const avgTime = totalTime / iterations;
  const opsPerSecond = (iterations / totalTime) * 1000;

  return { avgTime, totalTime, opsPerSecond };
}

function runBenchmarks() {
  console.log('='.repeat(80));
  console.log('BENCHMARK: getHoursStrings Performance');
  console.log('='.repeat(80));
  console.log();

  const iterations = 100000; // 100k iterations

  console.log(`Running ${iterations.toLocaleString()} iterations per scenario...\n`);

  for (const [scenarioName, data] of Object.entries(scenarios)) {
    const result = benchmark(
      scenarioName,
      () => getHoursStrings(data),
      iterations,
    );

    console.log(`📊 ${scenarioName}`);
    console.log(`   Average time:  ${result.avgTime.toFixed(6)} ms`);
    console.log(`   Total time:    ${result.totalTime.toFixed(2)} ms`);
    console.log(`   Ops/second:    ${Math.round(result.opsPerSecond).toLocaleString()}`);
    console.log();
  }

  console.log('='.repeat(80));
  console.log('ANALYSIS & RECOMMENDATIONS');
  console.log('='.repeat(80));
  console.log();

  // Simulate fetch scenario
  const fetchIterations = 1000; // Simulating 1000 studios fetched
  const sampleScenario = scenarios['Complex mixed schedule'];
  const fetchBenchmark = benchmark(
    'Fetch simulation',
    () => getHoursStrings(sampleScenario),
    fetchIterations,
  );

  console.log('🔍 Real-world scenario: Fetching list of 1000 studios');
  console.log(`   Total processing time: ${fetchBenchmark.totalTime.toFixed(2)} ms`);
  console.log(
    `   Per-studio overhead:   ${fetchBenchmark.avgTime.toFixed(6)} ms`,
  );
  console.log();

  // Recommendations
  console.log('💡 RECOMMENDATIONS:');
  console.log();

  if (fetchBenchmark.avgTime < 0.1) {
    console.log('✅ COMPUTE ON-THE-FLY');
    console.log('   The function is extremely fast (< 0.1ms per call).');
    console.log('   Benefits:');
    console.log('   • No data staleness - always up-to-date');
    console.log('   • No extra DB storage needed');
    console.log('   • Simpler architecture');
    console.log('   • Minimal performance impact even with 1000s of studios');
  } else if (fetchBenchmark.avgTime < 1) {
    console.log('⚠️  CONDITIONAL CACHING');
    console.log('   The function is reasonably fast but could add up.');
    console.log('   Recommendations:');
    console.log('   • Cache for high-traffic endpoints (public lists)');
    console.log('   • Compute on-the-fly for admin/single-studio views');
    console.log('   • Use Redis/memory cache rather than DB');
  } else {
    console.log('❌ CACHE IN DATABASE');
    console.log('   The function is slow enough to warrant caching.');
    console.log('   Recommendations:');
    console.log('   • Store computed result in DB');
    console.log('   • Recompute on opening hours update');
    console.log('   • Consider background job for bulk updates');
  }

  console.log();
  console.log('='.repeat(80));
}

// Run the benchmarks
runBenchmarks();
