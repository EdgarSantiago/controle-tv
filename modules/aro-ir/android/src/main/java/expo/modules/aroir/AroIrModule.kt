package expo.modules.aroir

import android.content.Context
import android.hardware.ConsumerIrManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Acesso ao emissor infravermelho do aparelho, quando ele existe.
class AroIrModule : Module() {
  private val ir: ConsumerIrManager?
    get() = appContext.reactContext?.getSystemService(Context.CONSUMER_IR_SERVICE) as? ConsumerIrManager

  override fun definition() = ModuleDefinition {
    Name("AroIr")

    Function("hasEmitter") {
      ir?.hasIrEmitter() == true
    }

    // pattern: tempos em microssegundos, alternando ligado e desligado.
    AsyncFunction("transmit") { frequency: Int, pattern: List<Int> ->
      ir?.transmit(frequency, pattern.toIntArray())
    }
  }
}
