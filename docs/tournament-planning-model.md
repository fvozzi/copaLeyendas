# Modelo de planificación del torneo

## Separación de responsabilidades

La estructura deportiva no depende de que ya existan inscripciones:

```text
Torneo
└── Categoría del torneo
    ├── Parejas previstas (cantidad de planificación)
    ├── Zonas
    │   ├── Cupo y sede
    │   ├── Lugares vacíos o parejas confirmadas
    │   └── Partidos
    └── Habilitaciones e inscripciones de esta edición
```

- **Parejas previstas** permite evaluar cupos, zonas y cuadro final sin crear personas, pagos ni inscripciones ficticias.
- **Inscripción confirmada** es la participación real. Nace de una habilitación vinculada a un torneo concreto.
- **Zona** puede existir vacía. Sus partidos funcionan como una plantilla y reciben participantes cuando se asignan parejas confirmadas.
- **Asignación fijada** es una pareja confirmada que debe conservar su zona en los próximos recálculos automáticos. Dirección puede moverla deliberadamente; el bloqueo acompaña a la pareja.

## Reglas

1. Una habilitación pertenece a un torneo y a una categoría habilitada en ese torneo.
2. Una inscripción hereda el torneo de su habilitación. Una inscripción histórica no participa en una edición nueva.
3. La cantidad prevista nunca habilita Mi Copa, pagos, camisetas ni participación deportiva.
4. Sólo las inscripciones confirmadas y presentes se asignan a zonas.
5. Recalcular conserva obligatoriamente las parejas fijadas y trata las demás asignaciones anteriores como preferencias.
6. Dirección puede modificar manualmente cualquier asignación mientras no haya partidos iniciados o resultados.
7. Si las parejas previstas superan los lugares configurados, la estructura no se puede aplicar hasta agregar cupo, zona o categoría.

## Flujo recomendado

1. Crear el torneo y sus categorías.
2. Informar parejas previstas por categoría.
3. Calcular o ajustar zonas, metodología, clasificadas y sedes.
4. Aplicar la estructura, incluso sin inscripciones, para generar zonas y partidos vacíos.
5. Emitir habilitaciones para ese torneo y recibir inscripciones.
6. Confirmar parejas, recalcular y fijar las asignaciones que no deben moverse.
7. Completar canchas y horarios desde Programa.
